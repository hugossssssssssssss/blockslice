import { gunzipSync, unzlibSync } from 'fflate';

export type NbtCompound = Record<string, unknown>;

export interface ParsedNbt {
  name: string;
  value: NbtCompound;
}

const TAG_END = 0;
const TAG_BYTE = 1;
const TAG_SHORT = 2;
const TAG_INT = 3;
const TAG_LONG = 4;
const TAG_FLOAT = 5;
const TAG_DOUBLE = 6;
const TAG_BYTE_ARRAY = 7;
const TAG_STRING = 8;
const TAG_LIST = 9;
const TAG_COMPOUND = 10;
const TAG_INT_ARRAY = 11;
const TAG_LONG_ARRAY = 12;

const textDecoder = new TextDecoder('utf-8');
const textEncoder = new TextEncoder();

function maybeDecompress(raw: Uint8Array): Uint8Array {
  if (raw.length >= 2) {
    // GZIP magic: 0x1f 0x8b
    if (raw[0] === 0x1f && raw[1] === 0x8b) {
      return gunzipSync(raw);
    }
    // ZLIB header (common CMF=0x78)
    if (raw[0] === 0x78 && (raw[1] === 0x01 || raw[1] === 0x5e || raw[1] === 0x9c || raw[1] === 0xda)) {
      try {
        return unzlibSync(raw);
      } catch {
        // Not actually zlib; fall through to raw NBT
      }
    }
  }
  return raw;
}

export function parseNbt(input: Uint8Array): ParsedNbt {
  const bytes = maybeDecompress(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;

  const ensure = (n: number) => {
    if (offset + n > bytes.length) {
      throw new Error('Arquivo NBT truncado ou corrompido.');
    }
  };

  const readUint8 = () => {
    ensure(1);
    return view.getUint8(offset++);
  };
  const readInt8 = () => {
    ensure(1);
    return view.getInt8(offset++);
  };
  const readInt16 = () => {
    ensure(2);
    const v = view.getInt16(offset, false);
    offset += 2;
    return v;
  };
  const readUint16 = () => {
    ensure(2);
    const v = view.getUint16(offset, false);
    offset += 2;
    return v;
  };
  const readInt32 = () => {
    ensure(4);
    const v = view.getInt32(offset, false);
    offset += 4;
    return v;
  };
  const readInt64 = () => {
    ensure(8);
    const v = view.getBigInt64(offset, false);
    offset += 8;
    return v;
  };
  const readFloat32 = () => {
    ensure(4);
    const v = view.getFloat32(offset, false);
    offset += 4;
    return v;
  };
  const readFloat64 = () => {
    ensure(8);
    const v = view.getFloat64(offset, false);
    offset += 8;
    return v;
  };
  const readString = () => {
    const len = readUint16();
    ensure(len);
    const slice = bytes.subarray(offset, offset + len);
    offset += len;
    return textDecoder.decode(slice);
  };

  const readPayload = (tagType: number): unknown => {
    switch (tagType) {
      case TAG_BYTE:
        return readInt8();
      case TAG_SHORT:
        return readInt16();
      case TAG_INT:
        return readInt32();
      case TAG_LONG:
        return readInt64();
      case TAG_FLOAT:
        return readFloat32();
      case TAG_DOUBLE:
        return readFloat64();
      case TAG_BYTE_ARRAY: {
        const len = readInt32();
        if (len < 0) throw new Error('Tamanho inválido em TAG_Byte_Array.');
        ensure(len);
        const out = new Int8Array(len);
        for (let i = 0; i < len; i++) out[i] = view.getInt8(offset + i);
        offset += len;
        return out;
      }
      case TAG_STRING:
        return readString();
      case TAG_LIST: {
        const elemType = readUint8();
        const len = readInt32();
        if (len <= 0) return [];
        const arr = new Array<unknown>(len);
        for (let i = 0; i < len; i++) {
          arr[i] = readPayload(elemType);
        }
        return arr;
      }
      case TAG_COMPOUND: {
        const obj: NbtCompound = {};
        while (true) {
          const childType = readUint8();
          if (childType === TAG_END) break;
          const childName = readString();
          obj[childName] = readPayload(childType);
        }
        return obj;
      }
      case TAG_INT_ARRAY: {
        const len = readInt32();
        if (len < 0) throw new Error('Tamanho inválido em TAG_Int_Array.');
        ensure(len * 4);
        const out = new Int32Array(len);
        for (let i = 0; i < len; i++) {
          out[i] = view.getInt32(offset, false);
          offset += 4;
        }
        return out;
      }
      case TAG_LONG_ARRAY: {
        const len = readInt32();
        if (len < 0) throw new Error('Tamanho inválido em TAG_Long_Array.');
        ensure(len * 8);
        const out = new BigInt64Array(len);
        for (let i = 0; i < len; i++) {
          out[i] = view.getBigInt64(offset, false);
          offset += 8;
        }
        return out;
      }
      default:
        throw new Error(`Tag NBT desconhecida: ${tagType}`);
    }
  };

  const rootType = readUint8();
  if (rootType !== TAG_COMPOUND) {
    throw new Error('Arquivo NBT inválido (raiz não é TAG_Compound).');
  }
  const name = readString();
  const value = readPayload(TAG_COMPOUND) as NbtCompound;
  return { name, value };
}

// --- Encoder (used by CLI tools & deterministic binary unit tests) ---

export type NbtTag =
  | { type: 'byte'; value: number }
  | { type: 'short'; value: number }
  | { type: 'int'; value: number }
  | { type: 'long'; value: bigint }
  | { type: 'float'; value: number }
  | { type: 'double'; value: number }
  | { type: 'byteArray'; value: Int8Array }
  | { type: 'string'; value: string }
  | { type: 'list'; itemType: 'int' | 'compound' | 'string'; value: unknown[] }
  | { type: 'compound'; value: Record<string, NbtTag> }
  | { type: 'intArray'; value: Int32Array }
  | { type: 'longArray'; value: BigInt64Array };

const TYPE_IDS: Record<NbtTag['type'], number> = {
  byte: TAG_BYTE,
  short: TAG_SHORT,
  int: TAG_INT,
  long: TAG_LONG,
  float: TAG_FLOAT,
  double: TAG_DOUBLE,
  byteArray: TAG_BYTE_ARRAY,
  string: TAG_STRING,
  list: TAG_LIST,
  compound: TAG_COMPOUND,
  intArray: TAG_INT_ARRAY,
  longArray: TAG_LONG_ARRAY,
};

export function encodeNbt(rootName: string, root: Extract<NbtTag, { type: 'compound' }>): Uint8Array {
  const chunks: Uint8Array[] = [];

  const pushBytes = (arr: Uint8Array) => chunks.push(arr);
  const pushU8 = (v: number) => pushBytes(new Uint8Array([v & 0xff]));
  const pushI16 = (v: number) => {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setInt16(0, v, false);
    pushBytes(b);
  };
  const pushU16 = (v: number) => {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, v, false);
    pushBytes(b);
  };
  const pushI32 = (v: number) => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, v, false);
    pushBytes(b);
  };
  const pushI64 = (v: bigint) => {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigInt64(0, v, false);
    pushBytes(b);
  };
  const pushStr = (s: string) => {
    const encoded = textEncoder.encode(s);
    pushU16(encoded.length);
    pushBytes(encoded);
  };

  const writeCompound = (obj: Record<string, NbtTag>) => {
    for (const [k, tag] of Object.entries(obj)) {
      pushU8(TYPE_IDS[tag.type]);
      pushStr(k);
      writePayload(tag);
    }
    pushU8(TAG_END);
  };

  const writePayload = (tag: NbtTag) => {
    switch (tag.type) {
      case 'byte':
        pushU8(tag.value);
        break;
      case 'short':
        pushI16(tag.value);
        break;
      case 'int':
        pushI32(tag.value);
        break;
      case 'long':
        pushI64(tag.value);
        break;
      case 'float': {
        const b = new Uint8Array(4);
        new DataView(b.buffer).setFloat32(0, tag.value, false);
        pushBytes(b);
        break;
      }
      case 'double': {
        const b = new Uint8Array(8);
        new DataView(b.buffer).setFloat64(0, tag.value, false);
        pushBytes(b);
        break;
      }
      case 'byteArray':
        pushI32(tag.value.length);
        pushBytes(new Uint8Array(tag.value.buffer, tag.value.byteOffset, tag.value.byteLength));
        break;
      case 'string':
        pushStr(tag.value);
        break;
      case 'list': {
        const itemCode = TYPE_IDS[tag.itemType];
        pushU8(itemCode);
        pushI32(tag.value.length);
        for (const item of tag.value) {
          if (tag.itemType === 'int') pushI32(item as number);
          else if (tag.itemType === 'string') pushStr(item as string);
          else writeCompound(item as Record<string, NbtTag>);
        }
        break;
      }
      case 'compound':
        writeCompound(tag.value);
        break;
      case 'intArray': {
        pushI32(tag.value.length);
        const b = new Uint8Array(tag.value.length * 4);
        const dv = new DataView(b.buffer);
        for (let i = 0; i < tag.value.length; i++) dv.setInt32(i * 4, tag.value[i], false);
        pushBytes(b);
        break;
      }
      case 'longArray': {
        pushI32(tag.value.length);
        const b = new Uint8Array(tag.value.length * 8);
        const dv = new DataView(b.buffer);
        for (let i = 0; i < tag.value.length; i++) dv.setBigInt64(i * 8, tag.value[i], false);
        pushBytes(b);
        break;
      }
    }
  };

  pushU8(TAG_COMPOUND);
  pushStr(rootName);
  writeCompound(root.value);

  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}
