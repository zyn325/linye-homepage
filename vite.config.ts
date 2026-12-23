import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'inline-game-entry',
    apply: 'build',
    // On high-latency links the second round trip can take longer than the game download.
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, chunk }) {
        if (!bundle || !chunk) return html;
        const script = `<script type="module" crossorigin src="./${chunk.fileName}"></script>`;
        if (chunk.imports.length || !html.includes(script)) throw new Error('Expected one standalone game entry');
        const code = chunk.code.replace(/<\/script/gi, '<\\/script');
        // Stream the opening rule before the game bytes, so a slow transfer has visible feedback.
        html = html.replace(script, '').replace('</body>', () => `<script type="module">${code}</script></body>`);
        for (const asset of Object.values(bundle)) {
          if (asset.type !== 'asset' || !asset.fileName.endsWith('.css')) continue;
          const tag = `<link rel="stylesheet" crossorigin href="./${asset.fileName}">`;
          // Keep font paths relative to the site root, including GitHub Pages subdirectories.
          const css = String(asset.source).replaceAll('url(./', 'url(./assets/');
          html = html.replace(tag, '').replace('<script type="module">', () => `<style>${css}</style><script type="module">`);
        }
        return html;
      }
    }
  }]
});
