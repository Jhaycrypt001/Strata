// Cloudflare build only (aliased in wrangler.jsonc). iconv-lite's browser
// field stubs out a module it still calls under nodejs_compat, which crashes
// Express at load. The JSON body parser only needs UTF decoding, which the
// runtime's TextDecoder already does.
const LABELS = { "utf8": "utf-8", "utf-8": "utf-8", "utf16le": "utf-16le", "utf-16le": "utf-16le", "ucs2": "utf-16le", "ucs-2": "utf-16le" };
const label = (encoding) => {
  const l = LABELS[String(encoding).toLowerCase()];
  // raw-body matches this exact message to answer 415 Unsupported Media Type.
  if (!l) throw new Error(`Encoding not recognized: '${encoding}'`);
  return l;
};
exports.encodingExists = (encoding) => !!LABELS[String(encoding).toLowerCase()];
exports.getDecoder = (encoding) => {
  const d = new TextDecoder(label(encoding));
  return { write: (buf) => d.decode(buf, { stream: true }), end: () => d.decode() };
};
exports.decode = (buf, encoding) => new TextDecoder(label(encoding)).decode(buf);
exports.encode = (str) => Buffer.from(String(str), "utf8");
