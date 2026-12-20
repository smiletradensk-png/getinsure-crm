import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SAF = FileSystem.StorageAccessFramework;
const KEY = 'rec_folder_uri';

export const getRecFolder = () => AsyncStorage.getItem(KEY);
export const clearRecFolder = async () => { await AsyncStorage.removeItem(KEY); cache = null; };

// Ask once for the folder where the dialer saves call recordings (Samsung: Recordings/Call)
export const pickRecFolder = async (): Promise<boolean> => {
  try {
    const hint = SAF.getUriForDirectoryInRoot('Recordings');
    const r = await SAF.requestDirectoryPermissionsAsync(hint);
    if (!r.granted) return false;
    await AsyncStorage.setItem(KEY, r.directoryUri);
    cache = null;
    return true;
  } catch { return false; }
};

export type RecFile = { uri: string; name: string; ts: number | null; digits: string };
let cache: { at: number; files: RecFile[] } | null = null;

const parse = (uri: string): RecFile => {
  let name = uri;
  try { name = decodeURIComponent(uri).split('/').pop() || uri; } catch {}
  let ts: number | null = null;
  let rest = name;
  // Samsung: "Call recording <name or number>_YYMMDD_HHMMSS.m4a" (also YYYYMMDD_HHMMSS); the stamp must not be glued to other digits
  const m = /(^|[^\d])(\d{6}|\d{8})[_-](\d{6})(?!\d)/.exec(name);
  if (m) {
    const d = m[2], tm = m[3];
    const yy = d.length === 8 ? +d.slice(0, 4) : 2000 + +d.slice(0, 2);
    const mo = +d.slice(d.length - 4, d.length - 2), dd = +d.slice(d.length - 2);
    ts = new Date(yy, mo - 1, dd, +tm.slice(0, 2), +tm.slice(2, 4), +tm.slice(4, 6)).getTime();
    if (isNaN(ts)) ts = null;
    rest = name.replace(m[0], m[1]);
  }
  return { uri, name, ts, digits: rest.replace(/\D/g, '') };
};

const AUDIO = /\.(m4a|mp3|amr|3gp|aac|wav|ogg|opus|mp4)$/i;

const listDir = async (dir: string, depth: number): Promise<string[]> => {
  let items: string[] = [];
  try { items = await SAF.readDirectoryAsync(dir); } catch { return []; }
  let out: string[] = [];
  for (const u of items) {
    let n = ''; try { n = decodeURIComponent(u).split('/').pop() || ''; } catch {}
    if (AUDIO.test(n)) out.push(u);
    else if (depth > 0 && !/\.[a-z0-9]{2,4}$/i.test(n)) out = out.concat(await listDir(u, depth - 1));
  }
  return out;
};

export const loadRecordings = async (force = false): Promise<RecFile[]> => {
  if (!force && cache && Date.now() - cache.at < 60000) return cache.files;
  const dir = await getRecFolder();
  if (!dir) return [];
  const uris = await listDir(dir, 2);
  const files = uris.map(parse);
  cache = { at: Date.now(), files };
  return files;
};

// find the recording that belongs to a call. The dialer starts recording once the call connects, so the file time
// is usually a little AFTER the call-log time (ring time). wide=true is used for hand-typed interactions.
export const findRecording = async (call: { ts: number; number?: string }, wide = false): Promise<RecFile | null> => {
  const files = await loadRecordings();
  const before = wide ? 15 * 60 * 1000 : 90 * 1000;
  const after = wide ? 15 * 60 * 1000 : 4 * 60 * 1000;
  let best: RecFile | null = null; let bestD = Infinity;
  for (const f of files) {
    if (!f.ts) continue;
    const diff = f.ts - call.ts;
    if (diff < -before || diff > after) continue;
    if (call.number && f.digits.length >= 10 && !f.digits.includes(call.number)) continue;
    const d = Math.abs(diff);
    if (d < bestD) { best = f; bestD = d; }
  }
  return best;
};
