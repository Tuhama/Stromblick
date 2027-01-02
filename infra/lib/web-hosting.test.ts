import { App, Stack } from "aws-cdk-lib";
import { CachePolicy, OriginRequestPolicy } from "aws-cdk-lib/aws-cloudfront";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import vercelJson from "../../apps/web/vercel.json";
import cdkJson from "../cdk.json";
import { appPage, asFunctionCode, withoutApiPrefix } from "./viewer-request";
import { CONTENT_SECURITY_POLICY, WebHosting } from "./web-hosting";

const stack = new Stack(new App({ context: cdkJson.context }), "Test");
new WebHosting(stack, "Web");
const template = Template.fromStack(stack);

/** The generated name of the only resource of a type, to check what points to it. */
function onlyId(type: string): string {
  const ids = Object.keys(template.findResources(type));
  const [id] = ids;
  if (id === undefined || ids.length > 1) throw new Error(`Expected one ${type}`);
  return id;
}

function functionId(code: string): string {
  const [id] = Object.keys(
    template.findResources("AWS::CloudFront::Function", { Properties: { FunctionCode: code } }),
  );
  if (id === undefined) throw new Error("No CloudFront Function has this code");
  return id;
}

const viewerRequest = (code: string) => [
  {
    EventType: "viewer-request",
    FunctionARN: { "Fn::GetAtt": [functionId(code), "FunctionARN"] },
  },
];

const hasDistribution = (config: object) => {
  template.hasResourceProperties("AWS::CloudFront::Distribution", {
    DistributionConfig: Match.objectLike(config),
  });
};

describe("the bucket", () => {
  it("is private, encrypted, and stays when the stack is deleted", () => {
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Retain",
      UpdateReplacePolicy: "Retain",
      Properties: {
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
        BucketEncryption: {
          ServerSideEncryptionConfiguration: [
            { ServerSideEncryptionByDefault: { SSEAlgorithm: "AES256" } },
          ],
        },
        WebsiteConfiguration: Match.absent(),
      },
    });
  });

  it("lets only this distribution read files, and nobody without HTTPS", () => {
    // Exactly these two statements: one more would be another way in.
    template.hasResourceProperties("AWS::S3::BucketPolicy", {
      PolicyDocument: {
        Statement: [
          Match.objectLike({
            Effect: "Deny",
            Action: "s3:*",
            Condition: { Bool: { "aws:SecureTransport": "false" } },
          }),
          Match.objectLike({
            Effect: "Allow",
            Action: "s3:GetObject",
            Principal: { Service: "cloudfront.amazonaws.com" },
            Condition: {
              StringEquals: {
                "AWS:SourceArn": {
                  "Fn::Join": [
                    "",
                    Match.arrayWith([{ Ref: onlyId("AWS::CloudFront::Distribution") }]),
                  ],
                },
              },
            },
          }),
        ],
      },
    });
  });

  it("is read through an origin access control that signs every request", () => {
    template.hasResourceProperties("AWS::CloudFront::OriginAccessControl", {
      OriginAccessControlConfig: {
        OriginAccessControlOriginType: "s3",
        SigningBehavior: "always",
        SigningProtocol: "sigv4",
      },
    });
    hasDistribution({
      Origins: Match.arrayWith([
        Match.objectLike({
          OriginAccessControlId: {
            "Fn::GetAtt": [onlyId("AWS::CloudFront::OriginAccessControl"), "Id"],
          },
        }),
      ]),
    });
  });
});

describe("the pages", () => {
  it("get index.html from the function, never from an error page", () => {
    hasDistribution({
      CustomErrorResponses: Match.absent(),
      DefaultRootObject: "index.html",
      DefaultCacheBehavior: Match.objectLike({
        ViewerProtocolPolicy: "redirect-to-https",
        FunctionAssociations: viewerRequest(asFunctionCode(appPage)),
      }),
    });
  });

  it("are cached only as long as their Cache-Control header says", () => {
    hasDistribution({
      DefaultCacheBehavior: Match.objectLike({
        CachePolicyId: { Ref: onlyId("AWS::CloudFront::CachePolicy") },
      }),
    });
    template.hasResourceProperties("AWS::CloudFront::CachePolicy", {
      CachePolicyConfig: {
        MinTTL: 0,
        DefaultTTL: 0,
        MaxTTL: 31_536_000,
        // A forwarded Host header would break the signed request to S3.
        ParametersInCacheKeyAndForwardedToOrigin: { HeadersConfig: { HeaderBehavior: "none" } },
      },
    });
  });

  it("come with the security headers, and so do the assets", () => {
    const policy = { Ref: onlyId("AWS::CloudFront::ResponseHeadersPolicy") };
    hasDistribution({
      DefaultCacheBehavior: Match.objectLike({ ResponseHeadersPolicyId: policy }),
      CacheBehaviors: Match.arrayWith([
        Match.objectLike({
          PathPattern: "/assets/*",
          CachePolicyId: CachePolicy.CACHING_OPTIMIZED.cachePolicyId,
          ResponseHeadersPolicyId: policy,
        }),
      ]),
    });
    template.hasResourceProperties("AWS::CloudFront::ResponseHeadersPolicy", {
      ResponseHeadersPolicyConfig: {
        SecurityHeadersConfig: {
          ContentSecurityPolicy: { ContentSecurityPolicy: CONTENT_SECURITY_POLICY },
          StrictTransportSecurity: {
            AccessControlMaxAgeSec: 63_072_000,
            IncludeSubdomains: true,
            Preload: true,
          },
          ContentTypeOptions: { Override: true },
          FrameOptions: { FrameOption: "DENY" },
          ReferrerPolicy: { ReferrerPolicy: "strict-origin-when-cross-origin" },
        },
      },
    });
  });

  it("have the same Content Security Policy as on Vercel", () => {
    const headers = vercelJson.headers.flatMap((entry) => entry.headers);
    const policy = headers.find((header) => header.key === "Content-Security-Policy");
    expect(CONTENT_SECURITY_POLICY).toBe(policy?.value);
  });
});

describe("/api/*", () => {
  it("goes to the API over HTTPS, uncached, without the prefix and without the site's host", () => {
    hasDistribution({
      CacheBehaviors: Match.arrayWith([
        Match.objectLike({
          PathPattern: "/api/*",
          AllowedMethods: ["GET", "HEAD", "OPTIONS", "PUT", "PATCH", "POST", "DELETE"],
          CachePolicyId: CachePolicy.CACHING_DISABLED.cachePolicyId,
          OriginRequestPolicyId:
            OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER.originRequestPolicyId,
          FunctionAssociations: viewerRequest(asFunctionCode(withoutApiPrefix)),
        }),
      ]),
      Origins: Match.arrayWith([
        Match.objectLike({
          DomainName: "stromblickapi-production.up.railway.app",
          CustomOriginConfig: Match.objectLike({
            OriginProtocolPolicy: "https-only",
            OriginReadTimeout: 60,
          }),
        }),
      ]),
    });
  });
});
