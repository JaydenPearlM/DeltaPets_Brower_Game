const fs = require('node:fs');
const path = require('node:path');

const output = path.resolve(__dirname, '../../output');

// Keep generated reports beside the project, including on a fresh checkout.
module.exports = function vaultOutput(relativePath) {
  const target = path.join(output, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  return target;
};
