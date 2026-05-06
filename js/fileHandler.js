/**
 * File Handler module.
 * Manages file selection, drag & drop, and basic validation.
 */

export class FileHandler {
    constructor() {
        this.bankFile = null;
        this.excelFile = null;
    }

    setupDragAndDrop(bankDropId, excelDropId, onFileSelected) {
        const bankDrop = document.getElementById(bankDropId);
        const excelDrop = document.getElementById(excelDropId);

        const preventDefaults = (e) => {
            e.preventDefault();
            e.stopPropagation();
        };

        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            bankDrop.addEventListener(eventName, preventDefaults, false);
            excelDrop.addEventListener(eventName, preventDefaults, false);
        });

        const handleDrop = (e, type) => {
            const dt = e.dataTransfer;
            const files = dt.files;
            if (type === 'bank') {
                this.handleFile(files, type, onFileSelected);  // FileList completo
            } else {
                this.handleFile(files[0], type, onFileSelected);
            }
        };

        bankDrop.addEventListener('drop', (e) => handleDrop(e, 'bank'), false);
        excelDrop.addEventListener('drop', (e) => handleDrop(e, 'excel'), false);

        
        bankDrop.addEventListener('dragenter', () => bankDrop.classList.add('drag-over'), false);
        bankDrop.addEventListener('dragleave', () => bankDrop.classList.remove('drag-over'), false);
        excelDrop.addEventListener('dragenter', () => excelDrop.classList.add('drag-over'), false);
        excelDrop.addEventListener('dragleave', () => excelDrop.classList.remove('drag-over'), false);
    }

    handleFile(file, type, callback) {
        // Rechaza nulos y FileList vacíos (usuario canceló el diálogo)
        if (!file) return;
        if (file instanceof FileList && file.length === 0) return;

        if (type === 'bank') {
            if (!this.bankFiles) this.bankFiles = [];
            if (file instanceof FileList) {
                this.bankFiles = [...file];
            } else if (Array.isArray(file)) {
                this.bankFiles = file;
            } else {
                // File individual (drag de un solo archivo)
                this.bankFiles = [file];
            }
            document.getElementById('bank-status').innerText = `✅ ${this.bankFiles.length} archivo(s) cargado(s)`;
        } else {
            this.excelFile = file instanceof FileList ? file[0] : file;
            document.getElementById('excel-status').innerText = `✅ ${this.excelFile.name}`;
        }

        if ((this.bankFiles && this.bankFiles.length > 0) && this.excelFile) {
            document.getElementById('btn-process').disabled = false;
        }

        if (callback) callback(file, type);
    }
}

