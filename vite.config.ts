import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: Number(process.env.PORT || 5180),
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.API_PORT || 8095}`,
        changeOrigin: true,
      },
      '/ollama-local': {
        target: 'http://127.0.0.1:11434',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ollama-local/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        codeSplitting: {
          minSize: 12000,
          maxSize: 450000,
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](?:react|react-dom)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-security',
              test: /node_modules[\\/](?:dompurify|zod)[\\/]/,
              priority: 40,
            },
            {
              name: 'ai-pipeline-knowledge',
              test: /src[\\/]canvas[\\/]ai[\\/]pipeline[\\/](?:domainBlueprints|agentKnowledgeBase|enterpriseDomainPacks|promptUnderstandingPro|stage03StructuralPlanning)/,
              priority: 30,
            },
            {
              name: 'ai-pipeline',
              test: /src[\\/]canvas[\\/]ai[\\/]pipeline[\\/](?!commitDelivery)/,
              priority: 25,
            },
            {
              name: 'ai-staging',
              test: /src[\\/]canvas[\\/]ai[\\/]staging[\\/]/,
              priority: 25,
            },
            {
              name: 'ai-tools',
              test: /src[\\/]canvas[\\/]ai[\\/](?:canvasTools|canvasToolDefinitions|toolSchemas|dynamicToolSelector|workspaceAiTools)/,
              priority: 25,
            },
            {
              name: 'ai-svg',
              test: /src[\\/]canvas[\\/]ai[\\/]svgIllustrationCompiler/,
              priority: 25,
            },
            {
              name: 'ai-studio-generators',
              test: /src[\\/]canvas[\\/]ai[\\/](?:noteGenerator|richNotesEngine|customComponentStudio)/,
              priority: 25,
            },
            {
              name: 'ai-providers',
              test: /src[\\/]canvas[\\/]ai[\\/](?:puterAiClient|geminiByokClient|groqByokClient|openAiCompatByokClient|ollamaClient|aiProviderSummary|jsonRepair)/,
              priority: 20,
            },
            {
              name: 'smart-renderers',
              test: /src[\\/]canvas[\\/]smart[\\/]renderers/,
              priority: 20,
            },
            {
              name: 'studio-code',
              test: /src[\\/]code[\\/]/,
              priority: 15,
            },
            {
              name: 'studio-simulation',
              test: /src[\\/]simulation[\\/]/,
              priority: 15,
            },
            {
              name: 'studio-workflows',
              test: /src[\\/]workflows[\\/]/,
              priority: 15,
            },
            {
              name: 'studio-plugins',
              test: /src[\\/]plugins[\\/]/,
              priority: 15,
            },
            {
              name: 'studio-semantic',
              test: /src[\\/]semantic[\\/]/,
              priority: 15,
            },
            {
              name: 'studio-versioning',
              test: /src[\\/]versioning[\\/]/,
              priority: 15,
            },
            {
              name: 'studio-intelligence',
              test: /src[\\/]intelligence[\\/]/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
});
