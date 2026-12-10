/**
 * The move page (/move on the old origin, built from move.html): a popup
 * opened by the app on the new origin. It lists what this device saved
 * here, and on "Copy" sends the chosen parts over (sender.ts). Plain DOM,
 * no app code: it loads fast and can't disturb the saved data.
 */
import { LEGACY_ORIGIN, MOVE_RECEIVERS, formatBytes } from './protocol';
import {
  OpenerChannel,
  planMove,
  runMove,
  scanOldData,
  type OldData,
  type Selection,
} from './sender';
import type { ReceiverMsg } from './protocol';

type Welcome = Extract<ReceiverMsg, { t: 'welcome' }>;

const body = document.getElementById('move-body')!;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { dataset?: Record<string, string> } = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const { dataset, ...rest } = props;
  Object.assign(node, rest);
  if (dataset) Object.assign(node.dataset, dataset);
  for (const c of children) if (c) node.append(c);
  return node;
}

function show(...nodes: (Node | string | null | false)[]): void {
  body.replaceChildren(...nodes.filter((n): n is Node | string => !!n));
}

function hostOf(origin: string): string {
  return new URL(origin).host;
}

function closeButton(label = 'Close'): HTMLButtonElement {
  return el('button', { type: 'button', className: 'secondary', textContent: label, onclick: () => window.close() });
}

/** Opened directly, or by a page that isn't Responder Brief. */
function showHowTo(): void {
  const home = MOVE_RECEIVERS[0];
  show(
    el(
      'p',
      {},
      `This page copies what Responder Brief saved on this device at ${location.host} to ${hostOf(home)}. ` +
        `To use it, open ${hostOf(home)} and choose “Bring my data”.`,
    ),
    el('p', {}, el('a', { className: 'button', href: home, textContent: `Open ${hostOf(home)}` })),
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function showPicker(data: OldData, welcome: Welcome, to: string, ch: OpenerChannel): void {
  const target = hostOf(to);
  const isNew = (f: { root: 'packs' | 'user-maps'; folder: string }) =>
    !welcome.have[f.root].includes(f.folder);
  const maps = data.maps.filter(isNew);
  const packs = data.packs.filter(isNew);
  const already = data.maps.length - maps.length + data.packs.length - packs.length;
  const sizeOf = (list: { bytes: number }[]) => list.reduce((n, f) => n + f.bytes, 0);

  const rows: { key: keyof Selection; label: string; note?: string; on: boolean }[] = [];
  if (data.drawings.length) rows.push({ key: 'drawings', label: `Drawings on ${plural(data.drawings.length, 'fire')}`, on: true });
  if (welcome.files && maps.length) {
    rows.push({
      key: 'maps',
      label: `${plural(maps.length, 'added map file')} · ${formatBytes(sizeOf(maps))}`,
      note: maps.map((m) => m.label).join(', '),
      on: true,
    });
  }
  if (welcome.files && packs.length) {
    rows.push({
      key: 'packs',
      label: `${plural(packs.length, 'offline fire')} · ${formatBytes(sizeOf(packs))}`,
      note: `${packs.map((p) => p.label).join(', ')}. You can also download these again.`,
      on: true,
    });
  }
  if (data.settings.length) rows.push({ key: 'settings', label: 'Settings (theme, map style)', on: true });

  const filesHere = data.maps.length + data.packs.length;
  if (!rows.length) {
    // Tell the app, so its banner stops offering the move.
    void ch.request({ t: 'end', summary: planMove(data, none, welcome).summary }).catch(() => undefined);
    show(
      el(
        'p',
        {},
        already
          ? `Everything saved here is already on ${target}.`
          : `Nothing to move: this device has no drawings, added maps or offline fires saved at ${location.host}.`,
      ),
      el('div', { className: 'actions' }, closeButton()),
    );
    return;
  }

  const boxes = new Map<keyof Selection, HTMLInputElement>();
  const list = el('ul', { className: 'items' });
  for (const r of rows) {
    const box = el('input', { type: 'checkbox', checked: r.on, name: r.key });
    boxes.set(r.key, box);
    list.append(
      el('li', {}, el('label', {}, box, el('span', {}, r.label, r.note ? el('small', {}, r.note) : null))),
    );
  }
  const sel = (): Selection => ({
    drawings: !!boxes.get('drawings')?.checked,
    settings: !!boxes.get('settings')?.checked,
    maps: !!boxes.get('maps')?.checked,
    packs: !!boxes.get('packs')?.checked,
  });

  const warn = el('p', { className: 'warn', hidden: true });
  const copy = el('button', { type: 'button', textContent: `Copy to ${target}`, dataset: { action: 'copy' } });
  const update = () => {
    const plan = planMove(data, sel(), welcome);
    copy.disabled = !plan.kv.length && !plan.folders.length;
    const free = welcome.freeBytes;
    warn.hidden = !(free !== null && plan.bytes > free * 0.9);
    warn.textContent = warn.hidden
      ? ''
      : `This needs ${formatBytes(plan.bytes)}, and about ${formatBytes(free ?? 0)} is free. Leave out offline fires and download them again later.`;
  };
  list.addEventListener('change', update);
  copy.onclick = () => void copyNow(data, sel(), welcome, to, ch);
  update();

  show(
    el('p', {}, `Found on this device at ${location.host}:`),
    list,
    already ? el('p', { className: 'muted' }, `${plural(already, 'item')} already on ${target} will be skipped.`) : null,
    !welcome.files && filesHere
      ? el('p', { className: 'muted' }, `This browser can't save files for ${target}, so added maps and offline fires stay here.`)
      : null,
    warn,
    el('div', { className: 'actions' }, copy, closeButton('Cancel')),
    el('p', { className: 'muted' }, `Nothing is removed from ${location.host}.`),
  );
}

const none: Selection = { drawings: false, settings: false, maps: false, packs: false };

async function copyNow(
  data: OldData,
  selection: Selection,
  welcome: Welcome,
  to: string,
  ch: OpenerChannel,
): Promise<void> {
  const plan = planMove(data, selection, welcome);
  const bar = el('progress', { max: Math.max(1, plan.bytes), value: 0 });
  const status = el('p', { className: 'muted' }, 'Starting…');
  let cancelled = false;
  const cancel = el('button', {
    type: 'button',
    className: 'secondary',
    textContent: 'Cancel',
    onclick: () => {
      cancelled = true;
      ch.send({ t: 'cancel' });
      window.close();
    },
  });
  show(
    el('p', {}, `Copying to ${hostOf(to)}…`),
    bar,
    status,
    el('p', { className: 'muted' }, 'Keep this window and the Responder Brief tab open.'),
    el('div', { className: 'actions' }, cancel),
  );
  try {
    await runMove(
      plan,
      ch,
      ({ sent, total, label }) => {
        bar.value = sent;
        status.textContent = `${Math.floor((sent / Math.max(1, total)) * 100)}% · ${formatBytes(sent)} of ${formatBytes(total)} · ${label}`;
      },
      () => cancelled,
    );
    bar.value = bar.max;
    show(
      el('p', { dataset: { state: 'done' } }, `Done. Your data is on ${hostOf(to)} now, and it also stays here.`),
      el('div', { className: 'actions' }, closeButton()),
    );
    setTimeout(() => window.close(), 2500);
  } catch (err) {
    if (cancelled) return;
    show(
      el('p', { className: 'warn', dataset: { state: 'error' } }, `The move stopped: ${(err as Error).message}.`),
      el('p', {}, 'Nothing was removed. Try again: finished items are skipped.'),
      el(
        'div',
        { className: 'actions' },
        el('button', { type: 'button', textContent: 'Try again', onclick: () => void start(to) }),
        closeButton(),
      ),
    );
  }
}

let channel: OpenerChannel | null = null;

async function start(to: string): Promise<void> {
  show(el('p', { className: 'muted' }, `Connecting to ${hostOf(to)}…`));
  channel?.close();
  const ch = new OpenerChannel(window.opener as Window, to);
  channel = ch;
  try {
    const [reply, data] = await Promise.all([ch.request({ t: 'hello' }, [], 10_000), scanOldData()]);
    if (reply.t !== 'welcome') throw new Error('unexpected reply');
    showPicker(data, reply, to, ch);
  } catch {
    showHowTo();
  }
}

function main(): void {
  // Storage inside an embedded frame is partitioned (and so empty), and a
  // frame could be dressed up to trick a click: run only as a window.
  if (window.top !== window.self) {
    show(el('p', {}, 'Open this page in its own window.'));
    return;
  }
  const to = new URLSearchParams(location.search).get('to');
  // Only the old origin has data to hand over (the same build serves both).
  if (location.origin !== LEGACY_ORIGIN || !window.opener || !to || !MOVE_RECEIVERS.includes(to)) {
    showHowTo();
    return;
  }
  void start(to);
}

main();
