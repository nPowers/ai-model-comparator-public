#!/usr/bin/env tsx
/**
 * Pre-render homepage to static HTML for improved FCP
 * This script generates a static HTML file for the homepage at build time
 */

import { renderToString } from "react-dom/server";
import fs from "fs";
import path from "path";
import React from "react";

// Simple homepage component for pre-rendering (without router/providers)
const PrerenderedHomepage = () => {
  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/20">
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-4xl mx-auto text-center space-y-8">
          <h1 className="text-5xl md:text-6xl font-bold bg-gradient-to-r from-primary to-blue-600 bg-clip-text text-transparent">
            Compare AI Models in Real-Time
          </h1>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Send your prompt to GPT-4, Claude, Gemini, and Grok simultaneously.
            Get instant comparisons, quality scores, and AI-powered consensus analysis.
          </p>
          <div className="flex gap-4 justify-center pt-4">
            <a
              href="/compare"
              className="inline-flex items-center justify-center rounded-md bg-primary px-8 py-3 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90"
            >
              Start Comparing
              <svg className="ml-2 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </a>
            <a
              href="/admin"
              className="inline-flex items-center justify-center rounded-md border border-input bg-background px-8 py-3 text-sm font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              Admin Dashboard
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

// HTML template with pre-rendered content
const generateHTML = (content: string) => {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/vite.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="Compare AI models in real-time. Send prompts to GPT-4, Claude, Gemini, and Grok simultaneously." />
    <title>AI Model Comparator - Compare GPT-4, Claude, Gemini & Grok</title>
    
    <!-- DNS Prefetch -->
    <link rel="dns-prefetch" href="https://your-oauth-server.example.com" />
    <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
    
    <!-- Preconnect -->
    <link rel="preconnect" href="https://your-oauth-server.example.com" crossorigin />
    
    <!-- Google Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    
    <style>
      /* Critical CSS for above-the-fold content */
      body {
        margin: 0;
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
      }
      #root {
        min-height: 100vh;
      }
      /* Prevent flash of unstyled content */
      .container {
        max-width: 1280px;
        margin: 0 auto;
      }
    </style>
  </head>
  <body>
    <div id="root">${content}</div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;
};

// Generate and save pre-rendered HTML
const main = () => {
  try {
    console.log("🔨 Pre-rendering homepage...");
    
    const content = renderToString(React.createElement(PrerenderedHomepage));
    const html = generateHTML(content);
    
    const outputDir = path.resolve(process.cwd(), "dist/public");
    const outputPath = path.join(outputDir, "index.prerendered.html");
    
    // Ensure output directory exists
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
    
    fs.writeFileSync(outputPath, html, "utf-8");
    
    console.log(`✅ Homepage pre-rendered successfully!`);
    console.log(`📄 Output: ${outputPath}`);
    console.log(`📦 File size: ${(Buffer.byteLength(html) / 1024).toFixed(2)} KB`);
  } catch (error) {
    console.error("❌ Pre-rendering failed:", error);
    process.exit(1);
  }
};

main();
