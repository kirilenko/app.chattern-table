// npm runs the project's own install hooks only after it has installed packages, so this cannot block
// `npm install`; it makes the mistake loud instead of silent. pnpm runs the hook too and passes through.
const userAgent = process.env.npm_config_user_agent ?? ''

if (!userAgent.startsWith('pnpm/')) {
  console.error(
    '\nThis project uses pnpm. Install dependencies with `pnpm i` or `npm run deps`.\n',
  )
  process.exit(1)
}
