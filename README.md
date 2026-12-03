# andrewmacheret.com

[![Deploy](https://github.com/andrewmacheret/andrewmacheret.com/actions/workflows/deploy.yml/badge.svg)](https://github.com/andrewmacheret/andrewmacheret.com/actions/workflows/deploy.yml) [![Canary](https://github.com/andrewmacheret/andrewmacheret.com/actions/workflows/canary.yml/badge.svg)](https://github.com/andrewmacheret/andrewmacheret.com/actions/workflows/canary.yml) [![License](https://img.shields.io/badge/license-MIT-lightgray.svg)](https://github.com/andrewmacheret/andrewmacheret.com/blob/master/LICENSE.md)

[My personal website.](https://andrewmacheret.com)

Plain static files in `www/`. Pushing to `master` syncs them to the `andrewmacheret.com` S3 bucket and invalidates CloudFront.

## Hosting

The `andrewmacheret.com` S3 bucket has static website hosting turned on, and a bucket policy that makes every object public. CloudFront serves it at `andrewmacheret.com` and `www.andrewmacheret.com`, with these settings that aren't in git:

- A custom cache policy, `andrewmacheret-site`, that keeps files for 5 minutes unless their `Cache-Control` header says otherwise, and ignores query strings.
- The security headers and redirect function below.
- Access logs go to the `logs.andrewmacheret.com` bucket under `cdn/`, which deletes them after 30 days.

Each project deploys to `projects/<name>/` from its own repo. Every deploy workflow, this one included, signs in with GitHub OIDC using the IAM role in the `AWS_ROLE_ARN` repo variable, and reads the distribution ID from the `CLOUDFRONT_DISTRIBUTION_ID` repo variable.

## Shared project styles

`www/projects.css` is the shared look for the project pages (cube, Monty Hall, NHL, raytracer, colorblind, text-to-speech, sprite-sandbox, map-game, no-drone-zones, vta-tracker). Each page loads it from `https://andrewmacheret.com/projects.css` before its own CSS, so it works the same on localhost and in production. That also means local dev always gets the deployed copy. Deploy this repo before a project that starts using a new class from it, and check a few projects after changing it, since they all pick up the change within about 5 minutes.

## Health checks

`www/healthcheck.js` runs the health check pages for this site and every project. A project's health check page loads it from this site and lists what to check. The top of the file explains the options. This site's own page checks the home page and everything it loads, the resume, the sitemap, the shared project styles and Google Analytics.

[andrewmacheret/canary](https://github.com/andrewmacheret/canary) starts each project's Canary workflow once a day, which opens its health check page and fails if anything is broken. Health check pages skip `analytics.js` so the canary doesn't count as a visit, and use `noindex` so search engines skip them.

## Resume

`resume.pdf` isn't in git. Each deploy downloads it from the [Google Doc](https://docs.google.com/document/d/1Kyydz3vJ1sYyvfwZWNPxarSqZHmeRYpszG_mF5fqH5o/edit). To publish edits, click "Run workflow" on the [Deploy workflow](https://github.com/andrewmacheret/andrewmacheret.com/actions/workflows/deploy.yml).

`/resume` (and anything else starting with `resume` that doesn't exist) redirects to `/resume.pdf`. That's a routing rule in the bucket's static website settings, not a file here.

## Redirects

`cloudfront/redirect.js` is the CloudFront Function `andrewmacheret-com-redirect`, which runs on every request so Google indexes each page at one URL. It sends `www.andrewmacheret.com` to `andrewmacheret.com`, and `/projects/cube/` to `/projects/cube`, with permanent 301s. It serves `/projects/cube` from `/projects/cube/index.html` itself, because S3 would send it to the slash version with a temporary 302.

So link to projects without the trailing slash, and give each page a canonical tag without it. Each project's deploy adds `<base href="/projects/<name>/">` to its HTML, so relative URLs still load from the project's folder. A new project needs that step too.

The deploy workflow doesn't publish the function. After editing it, run:

```
etag=$(aws --profile personal cloudfront describe-function --name andrewmacheret-com-redirect --query ETag --output text)
etag=$(aws --profile personal cloudfront update-function --name andrewmacheret-com-redirect --if-match $etag \
  --function-config '{"Comment":"www to apex, no trailing slashes","Runtime":"cloudfront-js-2.0"}' \
  --function-code fileb://cloudfront/redirect.js --query ETag --output text)
aws --profile personal cloudfront publish-function --name andrewmacheret-com-redirect --if-match $etag
```

## Security headers

The CloudFront distribution uses AWS's managed `SecurityHeadersPolicy`, set in its settings rather than in git. Every file gets HSTS (one year, without `includeSubDomains`, since the home server uses the subdomains), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` and `Referrer-Policy: strict-origin-when-cross-origin`. With `nosniff`, browsers won't run a script or stylesheet served with the wrong `Content-Type`, so upload them with `aws s3 sync` or `cp`, which set it from the file extension.

## Running your own copy of a project

Each project's README has a "Run your own copy" section with what's specific to it. They all share these steps.

For the page:

1. Host it anywhere static. To copy this setup, use an S3 bucket with static website hosting and a public-read bucket policy, and a CloudFront distribution in front of it with your domain and an ACM certificate in `us-east-1`.
2. Pages load `projects.css`, `healthcheck.js` and `analytics.js` from `https://andrewmacheret.com`. Remove the `analytics.js` tag, or your visits show up in my Google Analytics. Copy `projects.css` too if you want to change the look. The `<link rel="canonical">` and `og:` tags also point here.
3. Point `.github/workflows/canary.yml` at your page's `healthcheck/` URL, or delete it.

For the deploy workflow:

1. In IAM, add GitHub's OIDC provider once (`token.actions.githubusercontent.com`, audience `sts.amazonaws.com`).
2. Make a role whose trust policy only lets your repo's default branch assume it (`repo:<owner>/<repo>:ref:refs/heads/<branch>`). Give it only what the workflow does:
   - `s3:ListBucket` on the bucket, limited to the project's prefix, and `s3:PutObject` and `s3:DeleteObject` on `<bucket>/projects/<name>/*`
   - `cloudfront:CreateInvalidation` on the distribution
   - for a Lambda, `lambda:GetFunction`, `lambda:GetFunctionConfiguration`, `lambda:UpdateFunctionCode` and `lambda:UpdateFunctionConfiguration` on it, plus `lambda:InvokeFunction` if the workflow runs it
3. Set the `AWS_ROLE_ARN` repo variable to the role's ARN, and `CLOUDFRONT_DISTRIBUTION_ID` if the workflow clears a CloudFront cache. Until `AWS_ROLE_ARN` is set, the deploy job is skipped, so a fork only runs the tests.
4. Change the bucket, paths, function name and URLs in `.github/workflows/deploy.yml`. Most are in its `env:` block, and the rest are in the base URL, upload and smoke test steps. If your page is served from a folder URL with a trailing slash, you can delete the base URL step.

For a Lambda behind an API:

1. Create the function once, with the runtime and architecture from its README and an execution role with `AWSLambdaBasicExecutionRole` plus anything else the README lists. The deploy workflow sets the handler, memory, timeout and environment variables from then on.
2. Put an API Gateway HTTP API in front of it, with a `$default` route to the function (payload format 2.0). Add a custom domain with a regional ACM certificate and a Route 53 alias record.
3. Set CORS in the API's settings to your page's origin and its `localhost` dev server. API Gateway replaces any CORS headers the Lambda sends.
4. Throttle the `$default` stage so a flood can't run up the bill. Mine allow 20 requests a second with bursts of 40.
5. If the README mentions a daily refresh, add an EventBridge rule on that schedule that sends the JSON it lists, and allow `events.amazonaws.com` to invoke the function.
