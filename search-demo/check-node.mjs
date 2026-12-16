export function supportsNode(version) {
  const [major, minor] = version.split('.').map(Number);
  return (major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22;
}

if (!supportsNode(process.versions.node)) {
  throw new Error(`Node.js ${process.version}: require ^20.19.0 || >=22.12.0. Use Node.js 24 LTS.`);
}
