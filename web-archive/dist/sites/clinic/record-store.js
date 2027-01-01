"use strict";
(function (root) {
  class RecordStore {
    constructor(key, dbFactory = root.indexedDB) {
      this.key = key; this.factory = dbFactory; this.db = null; this.revision = 0; this.queue = Promise.resolve();
      this.source = Math.random().toString(36).slice(2);
    }
    async open() {
      if (!this.factory) throw new Error("当前环境不支持本机数据库，请使用 Safari 打开");
      this.db = await new Promise((resolve, reject) => {
        const request = this.factory.open("zhenjian-records", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("请关闭诊间其他窗口后重试"));
      });
      this.db.onversionchange = () => this.db.close();
      if (root.BroadcastChannel) {
        this.channel = new root.BroadcastChannel("zhenjian-records-" + this.key);
        this.channel.onmessage = (event) => {
          if (event.data !== this.source) root.dispatchEvent(new Event("zhenjian-storage-external"));
        };
      }
      return this;
    }
    async read() {
      return new Promise((resolve, reject) => {
        const tx = this.db.transaction("snapshots", "readonly");
        const request = tx.objectStore("snapshots").get(this.key);
        tx.oncomplete = () => { this.revision = request.result?.revision || 0; resolve(request.result?.entries || {}); };
        tx.onabort = tx.onerror = () => reject(tx.error || request.error);
      });
    }
    write(patch) {
      // Snapshot before waiting, so later keystrokes cannot alter an in-flight transaction.
      const captured = JSON.parse(JSON.stringify(patch));
      const run = () => new Promise((resolve, reject) => {
        const tx = this.db.transaction("snapshots", "readwrite");
        const store = tx.objectStore("snapshots"); const request = store.get(this.key); let error;
        request.onsuccess = () => {
          if ((request.result?.revision || 0) !== this.revision) {
            error = new Error("另一窗口已更新，请导出本页内容后刷新"); error.name = "RevisionConflict"; tx.abort(); return;
          }
          store.put({ revision: this.revision + 1, entries: { ...(request.result?.entries || {}), ...captured } }, this.key);
        };
        tx.oncomplete = () => { this.revision++; this.channel?.postMessage(this.source); resolve(); };
        tx.onabort = tx.onerror = () => reject(error || tx.error || request.error || new Error("保存失败"));
      });
      const job = this.queue.then(run); this.queue = job.catch(() => {}); return job;
    }
  }
  root.ZhenjianRecordStore = RecordStore;
  if (typeof module !== "undefined") module.exports = RecordStore;
})(globalThis);
