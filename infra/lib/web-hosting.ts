import { Duration, RemovalPolicy } from "aws-cdk-lib";
import {
  AllowedMethods,
  CacheCookieBehavior,
  CacheHeaderBehavior,
  CachePolicy,
  CacheQueryStringBehavior,
  Distribution,
  Function as CloudFrontFunction,
  FunctionCode,
  FunctionEventType,
  FunctionRuntime,
  HeadersFrameOption,
  HeadersReferrerPolicy,
  HttpVersion,
  OriginProtocolPolicy,
  OriginRequestPolicy,
  PriceClass,
  ResponseHeadersPolicy,
  ViewerProtocolPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { HttpOrigin, S3BucketOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import { type Role, PolicyStatement } from "aws-cdk-lib/aws-iam";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import { Construct } from "constructs";
import { appPage, asFunctionCode, withoutApiPrefix } from "./viewer-request";

/** Where the API runs. Railway for now; #107 and #108 move it to AWS. */
const API_HOST = "stromblickapi-production.up.railway.app";

/**
 * What the pages may load and call (ADR 0012). The same policy as in apps/web/vercel.json, and a
 * test keeps the two equal for as long as Vercel serves the site.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  // The assistant calls the API directly (ADR 0009); errors go to Sentry (ADR 0014).
  `connect-src 'self' https://${API_HOST} https://o4512498602344448.ingest.de.sentry.io`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * The web app: its built files in a private S3 bucket, and CloudFront in front, which answers
 * visitors from a location near them. /api/* goes to the API, so the browser sees one site.
 */
export class WebHosting extends Construct {
  readonly bucket: Bucket;
  readonly distribution: Distribution;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    // No website hosting on the bucket: that needs public access and has no HTTPS.
    this.bucket = new Bucket(this, "Bucket", {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // If the stack goes, the bucket stays. Deleting it is a decision for a person.
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // Each file's own Cache-Control header decides, and without one CloudFront asks S3 every time.
    // Why not a ready-made policy: CachingOptimized keeps a file for at least a second and, without
    // a header, for a day. UseOriginCacheControlHeaders passes the visitor's Host header on, and S3
    // then refuses the signed request.
    const siteCache = new CachePolicy(this, "SiteCache", {
      comment: "Follows the Cache-Control header of each file",
      minTtl: Duration.seconds(0),
      defaultTtl: Duration.seconds(0),
      maxTtl: Duration.days(365),
      headerBehavior: CacheHeaderBehavior.none(),
      queryStringBehavior: CacheQueryStringBehavior.none(),
      cookieBehavior: CacheCookieBehavior.none(),
      // CloudFront compresses only when the cache keeps the compressed versions apart.
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });

    const securityHeaders = new ResponseHeadersPolicy(this, "SecurityHeaders", {
      comment: "Security headers of the web app",
      securityHeadersBehavior: {
        contentSecurityPolicy: { contentSecurityPolicy: CONTENT_SECURITY_POLICY, override: true },
        // Two years, as Vercel sends it.
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(730),
          includeSubdomains: true,
          preload: true,
          override: true,
        },
        // Vercel does not send these three.
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
      },
    });

    // Origin access control: CloudFront signs its requests, and the bucket's policy lets in only
    // this distribution.
    const files = S3BucketOrigin.withOriginAccessControl(this.bucket);
    const site = {
      origin: files,
      viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      responseHeadersPolicy: securityHeaders,
      compress: true,
    };

    // No custom error pages: they apply to the whole distribution, so a 404 from the API would
    // turn into the app's page. The function on the default behavior does the job instead.
    this.distribution = new Distribution(this, "Distribution", {
      comment: "Stromblick web app",
      defaultRootObject: "index.html",
      httpVersion: HttpVersion.HTTP2_AND_3,
      // Europe and North America only: the cheapest class, and it includes Frankfurt.
      priceClass: PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        ...site,
        cachePolicy: siteCache,
        functionAssociations: [this.onViewerRequest("AppPage", appPage)],
      },
      additionalBehaviors: {
        // Vite puts a hash in these names, so a file never changes and can stay for long. No
        // function here: a missing file is an error, not the app's page.
        "/assets/*": { ...site, cachePolicy: CachePolicy.CACHING_OPTIMIZED },
        // The API sends its own security headers, so the site's do not apply here.
        "/api/*": {
          origin: new HttpOrigin(API_HOST, {
            protocolPolicy: OriginProtocolPolicy.HTTPS_ONLY,
            // How long the API may be silent. The assistant waits up to 30 seconds for the model,
            // which is also CloudFront's default, so that would cut it off at the last moment.
            readTimeout: Duration.seconds(60),
          }),
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_ALL,
          cachePolicy: CachePolicy.CACHING_DISABLED,
          // All but Host: Railway finds the app by its own host name.
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          functionAssociations: [this.onViewerRequest("WithoutApiPrefix", withoutApiPrefix)],
        },
      },
    });
  }

  /**
   * Lets a role put a new version of the site online, and nothing else: it can write files and clear
   * CloudFront's cache, but not read, list or delete files, or change the bucket or distribution.
   */
  allowDeploymentsBy(role: Role): void {
    // Not bucket.grantPut(): that also allows tags, retention and legal holds.
    role.addToPolicy(
      new PolicyStatement({
        actions: ["s3:PutObject"],
        resources: [this.bucket.arnForObjects("*")],
      }),
    );
    this.distribution.grantCreateInvalidation(role);
  }

  private onViewerRequest(id: string, rewrite: (path: string) => string) {
    return {
      eventType: FunctionEventType.VIEWER_REQUEST,
      function: new CloudFrontFunction(this, id, {
        code: FunctionCode.fromInline(asFunctionCode(rewrite)),
        runtime: FunctionRuntime.JS_2_0,
      }),
    };
  }
}
