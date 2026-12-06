# Repository Guidelines

## Project Structure & Module Organization

The working application is in `website/`, a pnpm-managed Next.js app. Route entry points and layouts live in `website/app/`; feature components are grouped under `website/components/` (`cart`, `checkout`, `product`, `profile`, and `site`), with reusable UI primitives in `components/ui/`. API adapters are in `website/lib/api/`, shared types and helpers are in `website/lib/`, authentication is in `lib/auth/`, and the browser-only mock services and fixtures are in `lib/mock/`. Static assets belong in `website/public/`. Use the `@/*` TypeScript alias for imports.

## Build, Test, and Development Commands

Run commands from `website/`:

```bash
pnpm install              # Install the locked dependency set
pnpm dev                  # Start the local Next.js development server
pnpm exec tsc --noEmit    # Run the strict TypeScript check
pnpm build                # Create a production build
pnpm start                # Serve the production build locally
```

There are currently no dedicated lint or test scripts. Before submitting changes, run the type check and production build, and manually exercise affected user flows in `pnpm dev`.

## Coding Style & Naming Conventions

Use strict TypeScript, two-space indentation, single quotes, trailing commas, and the existing formatting of nearby files. Name React components and component files in PascalCase, hooks as `useSomething`, utilities in lower camel case, and dynamic route folders with Next.js brackets (for example, `app/trees/[productId]`). Keep feature logic in its feature directory and use `cn` for conditional Tailwind classes. Prices are represented as whole cents; preserve that convention.

## Configuration and Mock Services

Empty `NEXT_PUBLIC_API_BASE_URL` and Cognito settings select the in-browser mock API/auth implementations. Set the corresponding public environment variables for AWS-backed development; never commit `.env*` files or credentials. Product images use `NEXT_PUBLIC_IMAGE_CDN_URL` when configured.

## Commits & Pull Requests

This checkout has no Git metadata or commit history, so repository-specific conventions cannot be confirmed. Use short, imperative subjects (for example, `Add cart quantity validation`) and keep commits focused. Pull requests should explain the behavior change, list validation commands, call out configuration/API assumptions, and include screenshots or a short recording for UI changes.
