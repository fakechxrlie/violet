Build a sleek, high-personality dark-mode marketing and sales landing site for an application called **VIOLET**, configured for clean deployment on **Vercel**.

### Stack & Vercel Readiness
- Use **Next.js (App Router) with TypeScript and Tailwind CSS** (unless the repo already uses another React/Vite setup, in which case adapt cleanly to it).
- Ensure `npm run build` passes with zero TypeScript or ESLint errors and is ready for zero-config Vercel deployment.

### Brand & Hero Copy
- **App Name:** `VIOLET`
- **Short Description Line:** Include a crisp, concise one-line description paired cleanly with the hero wordmark:
  `Precision software built for speed, control, and zero bloat. [PLACEHOLDER: Replace with exact 1-line pitch for VIOLET]`
- **Strict Anti-AI-Slop Rules:** Do NOT use generic SaaS hero layouts, 3-column feature card grids, stock/glassmorphic AI blobs, or generic purple-to-blue gradients. Make it feel editorial, tactile, and engineered.

### Visual Direction & Color System (Self-Contained Specs)
1. **Color Palette:**
   - Primary surfaces: deep obsidian/charcoal (`#08080A` and `#0D0D11`) with subtle hairline borders (`#1F1F26`).
   - Primary accent: **violet** (`#8B5CF6`, `#A855F7`, `#7C3AED`) paired with liquid-metallic / iridescent violet highlights and crisp off-white/silver text (`#F4F4F6` / `#A1A1AA`).
2. **Modular / Geometric Display Craft:**
   - Give the `VIOLET` branding bespoke geometric character—either via a custom SVG/grid-constructed modular display wordmark (sharp right-triangle / pinwheel / architectural grid geometry) or custom geometric display accents alongside bold editorial typography so it does not look like plain default system text.
3. **Oversized Statement Typography:**
   - Make `VIOLET` massive and commanding in the hero viewport, paired with tight Swiss/editorial metadata (e.g., build/version tag, status indicator, concise one-line description) so hierarchy is unmistakable.
4. **Controlled Liquid-Violet Distortion:**
   - Add a chromatic RGB-violet split or liquid-metallic distortion effect on the `VIOLET` display mark (subtle ambient shimmer on hover/click) while keeping the wordmark completely legible.
5. **Single-Viewport Lock & Bottom Navigation Dock:**
   - **No scrolling required on the initial landing screen.** Lock the desktop landing layout cleanly inside `100dvh` (`overflow-hidden` on desktop viewports, graceful responsive layout on mobile).
   - Build a high-contrast, tactile **bottom navigation bar** docked along the bottom edge of the screen (spanning full width with crisp spacing) that switches active views/panels inside the viewport (e.g., `01 / OVERVIEW`, `02 / FEATURES`, `03 / PRICING`, `04 / FAQ` + a primary `GET VIOLET` trigger).
6. **Tactile Grain & Atmospheric Depth:**
   - Layer a subtle CSS/SVG film grain or fine dot-matrix texture, soft radial lighting falloff behind the hero mark, and expressive hybrid letterform/monogram details so the canvas feels physical rather than flat.

### Sales & Conversion Flow
- Include clear licensing/pricing tier selection (using `[PLACEHOLDER: ...]` markers for real prices, tier names, version numbers, and download/checkout URLs), a primary **Get Violet / Buy** CTA, and a clean interactive checkout/purchase modal or drawer ready to wire up to Stripe/LemonSqueezy/crypto checkout later.

### Execution Instructions
1. Inspect the existing workspace first before installing packages or creating files.
2. Build the full vertical slice in one cohesive pass (locked `100dvh` layout, bottom navigation dock with working view switching, custom geometric + glitch `VIOLET` hero, one-line description, and interactive pricing/checkout modal).
3. Keep animations GPU-accelerated and respect `prefers-reduced-motion`.
4. Run `npm run build` / typecheck to verify zero errors, then summarize what was built and list every `[PLACEHOLDER]` to customize.