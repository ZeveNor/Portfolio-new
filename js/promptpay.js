// PromptPay (Thai QR, EMVCo) payload builder. Ported from the old qrcodeEngine.js.
const tlv = (id, value) => id + String(value.length).padStart(2, '0') + value;

export function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

/** id: phone (10 digits), national ID / tax ID (13) or e-wallet (15). amount in THB, 0 = payer types it. */
export function promptpayPayload(id, amount = 0) {
  const digits = String(id).replace(/\D/g, '');
  let type, target;
  if (digits.length >= 15) { type = '03'; target = digits; }
  else if (digits.length >= 13) { type = '02'; target = digits; }
  else { type = '01'; target = ('66' + digits.replace(/^0/, '')).padStart(13, '0'); }

  const amt = Number(amount);
  let data =
    tlv('00', '01') +
    tlv('01', amt > 0 ? '12' : '11') +
    tlv('29', tlv('00', 'A000000677010111') + tlv(type, target)) +
    tlv('58', 'TH') +
    tlv('53', '764') +
    (amt > 0 ? tlv('54', amt.toFixed(2)) : '') +
    '6304';
  return data + crc16(data);
}

export function isValidPromptpayId(id) {
  const n = String(id).replace(/\D/g, '').length;
  return n === 10 || n === 13 || n === 15;
}
