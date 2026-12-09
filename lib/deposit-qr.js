function buildDepositUpiUrl(depositUpiId, depositAmount, payeeName) {
  const params = new URLSearchParams({
    pa: depositUpiId,
    pn: payeeName,
    am: String(depositAmount),
    cu: 'INR'
  });
  return `upi://pay?${params}`;
}

function isValidDepositQrImage(mimetype, header) {
  if (!Buffer.isBuffer(header)) return false;
  if (mimetype === 'image/png') {
    return header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mimetype === 'image/jpeg') {
    return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (mimetype === 'image/webp') {
    return header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
}

module.exports = { buildDepositUpiUrl, isValidDepositQrImage };
