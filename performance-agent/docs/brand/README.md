# Lango AI logo

The Lango mark is the app's own vector mark (`src/components/ui.tsx`, `Logo`). The lettering is Poppins Bold
("Lango AI") and Poppins Medium ("Speak smarter. Learn faster."), converted to outlines, so the SVG files look the
same everywhere without the font installed. Brand gradient: `#F4477A` to `#D61F52`; brand pink `#EC2D5E`.

- `lango-ai-logo.svg` / `.png` (3840×1800): white logo on the pink gradient.
- `lango-ai-logo-white.svg` / `.png`: white logo, transparent background, for pink or dark backgrounds.
- `lango-ai-logo-pink.svg` / `.png`: pink mark with dark tagline, transparent background, for white backgrounds.
- `lango-ai-icon.svg`, `lango-ai-icon-2048.png`, `-1024.png`, `-512.png`: the square app icon.
- `lango-ai-banner.svg` / `.png` (3000×1000): the wide banner used on the Agentverse profile.

Use the SVG files wherever possible: they stay sharp at any size. `make_logo.py` rebuilds the SVG files
(`pip install fonttools uharfbuzz`, Poppins from `node_modules/@expo-google-fonts/poppins`).
