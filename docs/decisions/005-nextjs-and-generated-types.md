# 005: Next.js, with types generated from the API

**Problem.** The dashboard has many live parts, and its idea of the data must always match the backend's.

**Choice.** Next.js (React) with TypeScript and Tailwind CSS. `pnpm api-types` turns the API's OpenAPI description into TypeScript types. If the backend renames a field, the web type check fails before a user notices.

**Alternative.** Vite with React is smaller, and enough for a dashboard behind a login. Next.js also suits the public customer page (O3) later, and employers ask for it often.

**Cost.** Next.js changes quickly between versions. The dashboard loads its data in the browser, so for now we use little of what Next.js can do on the server.
