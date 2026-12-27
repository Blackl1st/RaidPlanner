'use strict';

const zlib = require('zlib');

/**
 * Encodes a Gargul v8.1.9 / Softres.it JSON payload into the exact
 * raw-zlib-deflated base64 import string expected by Gargul's SR importer.
 *
 * @param {object} payload
 * @returns {string}
 */
function encodeGargulPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid Gargul payload: expected a non-null object.');
  }
  const jsonBytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const compressed = zlib.deflateSync(jsonBytes, { level: 9 });
  return compressed.toString('base64');
}

module.exports = {
  encodeGargulPayload,
};
