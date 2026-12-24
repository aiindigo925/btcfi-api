# npm: how we take new packages

Harmful versions of packages are often found within days. So we wait.

## Rules

1. **No version younger than 7 days.** This is for new packages, updates and security fixes. A younger fix only when it is urgent, and after a look at who published it and what changed.
2. **The lock file decides.** Install with `npm ci`. A change of `package-lock.json` is a commit of its own.
3. **Exact versions** for new packages (`save-exact=true` in `.npmrc`).
4. **Install scripts stay off** where the package works without them: `npm ci --ignore-scripts`. This project does.

## Look at the age of a version

```bash
npm view <package> time --json
```

`min-release-age=7` stands in `.npmrc`. Not every version of npm obeys it, so look yourself.

## Before a change goes in

```bash
npm run lint:lockfile    # every package comes from the npm registry, over https
npm audit                # nothing new
npx tsc --noEmit
node --test --test-concurrency=1 tests/security/*.test.mjs
```

## If a package turns out to be harmful

1. Is it here? `npm ls <package>`
2. Take the version out, install again from a clean lock file.
3. Treat every secret that the machine could read as seen by others.
4. Tell the users in the [changelog](docs/CHANGELOG.md).

Questions, or a harmful package found here: security@aiindigo.com
