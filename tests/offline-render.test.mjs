import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PY = process.platform === 'win32' ? 'python' : 'python3';
let hasPlaywright = true;
try {
  execFileSync(PY, ['-c', 'import playwright'], { stdio: 'pipe' });
} catch {
  hasPlaywright = false;
}

const PY_DRIVER = [
  'import json, sys',
  'from playwright.sync_api import sync_playwright',
  'msgs = []',
  'with sync_playwright() as pw:',
  '    b = pw.chromium.launch(headless=True)',
  '    pg = b.new_page()',
  '    pg.on("console", lambda m: msgs.append(f"[{m.type}] {m.text}"))',
  '    pg.on("pageerror", lambda e: msgs.append(f"[pageerror] {e}"))',
  '    pg.goto("http://127.0.0.1:4317/tests/offline.html", wait_until="load", timeout=60000)',
  '    pg.wait_for_function("document.getElementById(\'result\').textContent.startsWith(\'RESULT \')", timeout=90000)',
  '    txt = pg.inner_text("#result")',
  '    b.close()',
  'print(txt[:2000])',
  'for m in msgs:',
  '    if "error" in m.lower() or "pageerror" in m:',
  '        print(m[:400])',
  'data = json.loads(txt[len("RESULT "):])',
  'def check(name, cond):',
  '    print(("PASS " if cond else "FAIL ") + name)',
  '    return cond',
  'ok = True',
  'if "error" in data:',
  '    print("HARNESS ERROR:", data["error"][:500])',
  '    sys.exit(1)',
  'new = partial = None',
  'p = data["parts"]',
  'ok &= check("kick peaks", p["kick"]["peak"] > 0.3)',
  'ok &= check("kick onset at loop start", 0.03 < p["kick"]["onset"] < 0.12)',
  'ok &= check("snare peaks", p["snare"]["peak"] > 0.3)',
  'ok &= check("snare onset on step 5", 0.33 < p["snare"]["onset"] < 0.44)',
  'ok &= check("hat onset at loop start", 0.03 < p["hat"]["onset"] < 0.12)',
  'ok &= check("ghost audible when soloed", p["ghost"]["peak"] > 0.02)',
  'ok &= check("ghost audible in first bars", 0.03 < p["ghost"]["onset"] < 1.3)',
  'ok &= check("no NaNs in solo renders", all(p[q]["nan"] == 0 for q in p))',
  'f = data["full"]',
  'ok &= check("full mix bounded by limiter", 0.3 < f["peak"] <= 1.0)',
  'ok &= check("full mix has energy", f["rms"] > 0.02)',
  'ok &= check("full mix frame count exact", f["frames"] == int(2.4 * 44100))',
  'ok &= check("reverse decorrelates snare", abs(data["revSnareCorr"]) < 0.6)',
  'ok &= check("reverse still peaks", data["revSnarePeak"] > 0.2)',
  'ok &= check("swing moves odd-step ghosts", abs(data["swingGhostCorr"]) < 0.98)',
  'ok &= check("roll changes the signal", abs(data["rollCorr"]) < 0.95)',
  'ok &= check("roll still peaks", data["rollPeak"] > 0.2)',
  'ok &= check("tape stop silences the tail", data["tapeHeadRms"] > 0.01 and data["tapeTailRms"] < data["tapeHeadRms"] * 0.08)',
  'ok &= check("master delay echoes the kick", abs(data["delayCorr"]) < 0.98 and data["delayPeak"] > 0.2)',
  'ok &= check("all master fx together stay bounded", data["allFx"]["peak"] <= 1.0 and data["allFx"]["rms"] > 0.02)',
  'ok &= check("all master fx render without NaN", data["allFx"]["nan"] == 0)',
  'ok &= check("phrase variation leaves bar 1 untouched", data["plainBarCorr"] > 0.999)',
  'ok &= check("phrase variation changes bar 4", abs(data["phraseBarCorr"]) < 0.98)',
  'ok &= check("chop pads sound after chop/swap/reverse/pitch", data["padPeak"] > 0.03 and data["padNan"] == 0)',
  'ok &= check("swap moved the custom sample state", data["padSwapped"] == True)',
  'sys.exit(0 if ok else 1)',
].join('\n');

async function waitForServer(port, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/');
      if (r.ok) return true;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

test('offline render: parts aligned, reverse/roll/tape behave', { skip: !hasPlaywright && 'needs python + playwright (pip install playwright)' }, async () => {
  const server = spawn(process.execPath, ['scripts/serve.mjs'], {
    env: { ...process.env, PORT: '4317' },
    stdio: 'pipe',
  });
  try {
    assert.ok(await waitForServer(4317), 'dev server did not come up');
    const pyFile = join(tmpdir(), 'amen_offline_driver.py');
    writeFileSync(pyFile, PY_DRIVER);
    const out = execFileSync(PY, [pyFile], {
      encoding: 'utf8',
      timeout: 240000,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    process.stdout.write(out);
    assert.ok(out.includes('FAIL ') === false, 'offline render checks failed');
  } finally {
    server.kill();
  }
});
