# A clean copy for another repository

`npm run copy:clean -- <folder>` writes only what the app needs: the source files its build reads, the icons and one
function. Tests, notes, plans, workflows, news files and history stay out. The template in `scripts/clean-copy/template`
adds the Netlify settings. Every file is searched for the names of this project and its owner; one find stops the copy.

The folder may be a clone of the other repository. Its history stays and everything else is replaced, so a commit there
shows what changed. Write a message of your own: Netlify skips a commit with `[skip ci]` in it.

The copy does not hold the address of the news. Set it in Netlify as the environment variable `NEWS_SOURCE`, as
`owner/name` of the repository in `src/config/publicStore.js`. A build without it stops and says so.
