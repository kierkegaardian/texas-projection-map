// @ts-check

var TexasLearningBackupUI = (() => {
    /** @typedef {{getStore:()=>BackupStore,importBackup:(store:BackupStore)=>{names:string[],saved:boolean}}} Manager */
    /** @typedef {{manager:Manager,exportButton:HTMLButtonElement,importButton:HTMLButtonElement,fileInput:HTMLInputElement,preview:HTMLElement,previewText:HTMLElement,confirmButton:HTMLButtonElement,cancelButton:HTMLButtonElement,status:HTMLElement,onBeforeImport:()=>void,onAfterImport:()=>void}} Options */
    /** @typedef {{getPlatform?:()=>string,Plugins?:{Filesystem?:{writeFile?:(args:{path:string,data:string,directory:string,encoding:string})=>Promise<{uri:string}>},Share?:{share?:(args:{title:string,text:string,files:string[],dialogTitle:string})=>Promise<unknown>}}}} NativeCapacitor */

    /** @returns {{writeFile:(args:{path:string,data:string,directory:string,encoding:string})=>Promise<{uri:string}>,share:(args:{title:string,text:string,files:string[],dialogTitle:string})=>Promise<unknown>}|null} */
    function nativePlugins() {
        const capacitor = /** @type {Window & {Capacitor?:NativeCapacitor}} */ (window).Capacitor;
        if (capacitor?.getPlatform?.() !== 'android') return null;
        const filesystem = capacitor.Plugins?.Filesystem;
        const share = capacitor.Plugins?.Share;
        if (typeof filesystem?.writeFile !== 'function' || typeof share?.share !== 'function') return null;
        return {writeFile:filesystem.writeFile.bind(filesystem),share:share.share.bind(share)};
    }

    /** @param {string} data @param {string} filename */
    async function exportFile(data, filename) {
        const android = /** @type {Window & {Capacitor?:NativeCapacitor}} */ (window).Capacitor?.getPlatform?.() === 'android';
        if (android) {
            const plugins = nativePlugins();
            if (!plugins) throw new Error('Android file sharing is unavailable in this build.');
            const file = await plugins.writeFile({path:filename,data,directory:'CACHE',encoding:'utf8'});
            if (!file?.uri) throw new Error('Android did not create the backup file.');
            await plugins.share({title:'Texas Projection learner backup',text:'Save this file somewhere you can find it later.',files:[file.uri],dialogTitle:'Save or share learner backup'});
            return 'Share sheet opened. Choose a destination to keep the backup.';
        }
        const url = URL.createObjectURL(new Blob([data],{type:'application/json'}));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return 'Backup download started. Keep the file somewhere safe.';
    }

    /** @param {Options} options */
    function init(options) {
        /** @type {BackupStore|null} */ let pending = null;
        const show = (/** @type {string} */ message) => { options.status.textContent = message; };
        function clearPreview() {
            pending = null;
            options.fileInput.value = '';
            options.preview.hidden = true;
            options.previewText.textContent = '';
        }
        options.exportButton.addEventListener('click', async () => {
            options.exportButton.disabled = true;
            try {
                options.onBeforeImport();
                const data = TexasLearningBackup.serialize(options.manager.getStore(),new Date().toISOString());
                const date = new Date().toISOString().slice(0,10);
                show(await exportFile(data,`texas-projection-learners-${date}.json`));
            } catch (error) {
                show(error instanceof Error ? error.message : 'Backup could not be exported.');
            } finally {
                options.exportButton.disabled = false;
            }
        });
        options.importButton.addEventListener('click', () => options.fileInput.click());
        options.fileInput.addEventListener('change', async () => {
            const file = options.fileInput.files?.[0];
            clearPreview();
            if (!file) return;
            try {
                if (file.size > TexasLearningBackup.MAX_BYTES) throw new Error('Backup file is too large.');
                const candidate = TexasLearningBackup.parse(await file.text());
                pending = candidate;
                const names = Object.values(candidate.profiles).map(profile => profile.name);
                options.previewText.textContent = `Add ${names.length} learner${names.length === 1 ? '' : 's'}: ${names.join(', ')}. Existing learners will be kept. Reimporting adds copies.`;
                options.preview.hidden = false;
                options.confirmButton.focus();
                show('Review the learners, then choose Add learners or Cancel.');
            } catch (error) {
                show(error instanceof Error ? error.message : 'Backup could not be read.');
            }
        });
        options.confirmButton.addEventListener('click', () => {
            if (!pending) return;
            try {
                options.onBeforeImport();
                const result = options.manager.importBackup(pending);
                clearPreview();
                options.onAfterImport();
                show(result.saved
                    ? `Added ${result.names.length} learner${result.names.length === 1 ? '' : 's'}. Existing learners were kept.`
                    : 'Learners were added but are not saved on this device. Use Retry saving.');
                options.importButton.focus();
            } catch (error) {
                show(error instanceof Error ? error.message : 'Backup could not be imported.');
            }
        });
        options.cancelButton.addEventListener('click', () => {
            clearPreview();
            show('Import cancelled.');
            options.importButton.focus();
        });
    }
    return {init,exportFile};
})();
globalThis.TexasLearningBackupUI = TexasLearningBackupUI;
