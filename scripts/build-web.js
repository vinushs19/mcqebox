'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');

const MODULES = [
  { id: 'shared/constants', file: 'src/shared/constants.js' },
  { id: 'core/colorDetector', file: 'src/core/colorDetector.js' },
  { id: 'core/domRadioInspector', file: 'src/core/domRadioInspector.js' },
  { id: 'core/mouseGuard', file: 'src/core/mouseGuard.js' },
  { id: 'core/stateMachine', file: 'src/core/stateMachine.js' },
];

function resolveId(fromId, reqPath) {
  if (reqPath === '../shared/constants') return 'shared/constants';
  if (reqPath === './colorDetector') return 'core/colorDetector';
  if (reqPath === './domRadioInspector') return 'core/domRadioInspector';
  if (reqPath === './mouseGuard') return 'core/mouseGuard';
  if (reqPath === './stateMachine') return 'core/stateMachine';
  throw new Error(`Unsupported require("${reqPath}") in ${fromId}`);
}

function buildCoreBundle() {
  const parts = [
    '// Auto-generated from src/shared and src/core by scripts/build-web.js',
    '(function (global) {',
    "  'use strict';",
    '  var factories = {};',
    '  var cache = {};',
    '  function load(id) {',
    '    if (cache[id]) return cache[id].exports;',
    '    var mod = { exports: {} };',
    '    cache[id] = mod;',
    '    factories[id](mod, mod.exports, function (req) {',
    '      return load(resolve(id, req));',
    '    });',
    '    return mod.exports;',
    '  }',
    '  function resolve(fromId, reqPath) {',
    "    if (reqPath === '../shared/constants') return 'shared/constants';",
    "    if (reqPath === './colorDetector') return 'core/colorDetector';",
    "    if (reqPath === './domRadioInspector') return 'core/domRadioInspector';",
    "    if (reqPath === './mouseGuard') return 'core/mouseGuard';",
    "    if (reqPath === './stateMachine') return 'core/stateMachine';",
    '    throw new Error("Unsupported require: " + reqPath + " from " + fromId);',
    '  }',
  ];

  for (const mod of MODULES) {
    const src = fs.readFileSync(path.join(ROOT, mod.file), 'utf8');
    // Validate requires at build time
    const reqMatches = [...src.matchAll(/require\(['"]([^'"]+)['"]\)/g)];
    for (const m of reqMatches) {
      resolveId(mod.id, m[1]);
    }
    parts.push(`  factories['${mod.id}'] = function (module, exports, require) {`);
    parts.push(src);
    parts.push('  };');
  }

  parts.push('  global.McqEboxCore = {');
  parts.push("    constants: load('shared/constants'),");
  parts.push("    colorDetector: load('core/colorDetector'),");
  parts.push("    domRadioInspector: load('core/domRadioInspector'),");
  parts.push("    mouseGuard: load('core/mouseGuard'),");
  parts.push("    stateMachine: load('core/stateMachine'),");
  parts.push('  };');
  parts.push('})(window);');

  fs.mkdirSync(DOCS_DIR, { recursive: true });
  fs.writeFileSync(path.join(DOCS_DIR, 'app-core.js'), parts.join('\n'), 'utf8');
}

function copyStyles() {
  const css = fs.readFileSync(path.join(ROOT, 'src/renderer/styles.css'), 'utf8');
  const extraCss = `
/* Web App Additions */
.target-iframe {
  width: 100%;
  height: 440px;
  border: 1px solid #334155;
  border-radius: 6px;
  background: #ffffff;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.web-notice {
  background: rgba(56, 189, 248, 0.1);
  border: 1px solid rgba(56, 189, 248, 0.35);
  color: #bae6fd;
  border-radius: 6px;
  padding: 8px 10px;
  font-size: 12px;
  margin-bottom: 10px;
  line-height: 1.45;
}
.bookmarklet-box {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 8px;
}
.bookmarklet-link {
  display: inline-block;
  padding: 6px 12px;
  border-radius: 6px;
  background: #0284c7;
  color: #ffffff;
  font-weight: 600;
  font-size: 12px;
  text-decoration: none;
  cursor: grab;
}
`;
  fs.writeFileSync(path.join(DOCS_DIR, 'styles.css'), css + '\n' + extraCss, 'utf8');
}

buildCoreBundle();
copyStyles();
console.log('Built docs/app-core.js and docs/styles.css');
