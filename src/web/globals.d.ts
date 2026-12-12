// Lets TypeScript accept `import './styles.css'`. esbuild turns that import into public/assets/main.css.
declare module '*.css';
