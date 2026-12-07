# GitHub Pages web release

\`Deploy web app to GitHub Pages\` builds and inspects the static package on a
qualifying pull request. **A pull request does not upload a Pages artifact or
publish.** A website change pushed or merged to Main builds a fresh package,
publishes that same package, and verifies the served HTML points to the exact
JavaScript bytes. A failed verification is not a claim that the deployment
rolled back.

- Pages publishing source: **GitHub Actions**. The **github-pages** environment
  must allow **main**. These were configured when this workflow was introduced;
  do not switch to a branch-based publisher.
- The existing GitHub Pages project URL and relative project asset paths are
  preserved. GitHub Pages uses the bundled Sections snapshot, not Netlify's
  serverless Sections relay. The build excludes private/debug files and does
  not embed the Git revision in browser assets. The Actions run retains source
  provenance.
- The Web workflow uploads only \`dist\` and never modifies Main, a Pages
  branch, or a Netlify site. Its deploy job uses Pages and OIDC permissions
  only after the read-only build succeeds.
- Generated snapshots in \`public/data\` and \`public/newsdata\` alone do not
  start a website deployment. When publishing the website, the artifact
  includes the snapshots present on Main in that build. The scheduled
  producers and separate Netlify data-publication workflow are unchanged.
- A manual **Run workflow** from Main is available for an intentional publish
  or recovery. After publication, check the deploy environment URL and the
  **Verify served entry bytes** step. If it has not matched after retries,
  distinguish deploy-action success from propagation or wrong-release failure.

The public project URL still exposes the project path. This workflow does not
rename the project or hide GitHub repository history.
