const fs = require('fs');
const path = require('path');

const cssPath = path.join(__dirname, 'src', 'App.css');
let css = fs.readFileSync(cssPath, 'utf8');

// Replace obvious hardcoded light backgrounds
css = css.replace(/background:\s*white;/g, 'background: var(--color-secondary);');
css = css.replace(/background:\s*#fff;/gi, 'background: var(--color-secondary);');
css = css.replace(/background:\s*#ffffff;/gi, 'background: var(--color-secondary);');

// Replace table borders and other hardcoded colors
css = css.replace(/background:\s*#f8fafc;/gi, 'background: var(--color-secondary);');
css = css.replace(/border(-[a-z]+)?:\s*1px\s+solid\s+#e2e8f0;/gi, 'border$1: 1px solid rgba(255, 255, 255, 0.1);');
css = css.replace(/color:\s*#1f2937;/gi, 'color: white;');
css = css.replace(/color:\s*#1a202c;/gi, 'color: white;');

fs.writeFileSync(cssPath, css, 'utf8');
console.log('App.css updated for dark mode.');
