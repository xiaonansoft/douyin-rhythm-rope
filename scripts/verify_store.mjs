// Node unit check for DouBridgeStore cloud merge + save coalescing (v0.1.4)
const SRC = process.argv[2];
globalThis.localStorage = undefined;           // native host w/o localStorage
let cloudSaves = [];
let resolveLoad;
globalThis.window = {
  dy: {
    loadArchive: () => new Promise((r) => { resolveLoad = r; }),
    saveArchive: (s) => { cloudSaves.push(JSON.parse(s)); return Promise.resolve({ ok: true }); },
  },
};
const { DouBridgeStore } = await import(SRC);
const roster = [{ id: 'girl', unlockScore: 0 }, { id: 'boy', unlockScore: 0 }, { id: 'panda', unlockScore: 35 }, { id: 'duck', unlockScore: 75 }];
const s = new DouBridgeStore();
await s.init();                                  // resolves after 800ms race
// player finishes a 40-point run before the cloud answers (cloud not settled yet -> no cloud write)
s.submitScore(40, roster);
s.markBoxOpened(['skin:scallion', 'skin:ramen', 'char:panda']);
// cloud answers late with an older, lower archive
resolveLoad({ ok: true, exist: true, archive: JSON.stringify({ bestScore: 20, unlockedIds: ['girl', 'boy'], unlockedSkins: ['classic', 'scallion'], openedBoxes: ['skin:scallion'], selectedCharId: 'boy' }) });
await new Promise((r) => setTimeout(r, 400));
const a = s.archive;
const res = { best: a.bestScore, panda: a.unlockedIds.includes('panda'), opened: a.openedBoxes, cloudSaves: cloudSaves.length, lastCloudBest: cloudSaves.length ? cloudSaves[cloudSaves.length - 1].bestScore : null };
// coalescing: 4 saves in a burst -> 1 cloud write
cloudSaves = [];
s.setSelectedChar('girl'); s.setRopeSkin('ramen'); s.submitScore(10, roster); s.markBoxOpened(['skin:cable']);
await new Promise((r) => setTimeout(r, 400));
res.burstWrites = cloudSaves.length;
console.log(JSON.stringify(res));
const ok = res.best === 40 && res.panda && res.opened.includes('char:panda') && res.cloudSaves >= 1 && res.lastCloudBest === 40 && res.burstWrites === 1;
console.log(ok ? 'STORE PASS' : 'STORE FAIL');
process.exit(ok ? 0 : 1);
