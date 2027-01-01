import { EncryptedPDFError, PDFDocument } from '@cantoo/pdf-lib';
import {
	App,
	ButtonComponent,
	FuzzySuggestModal,
	Modal,
	Notice,
	Setting,
	TFile,
} from 'obsidian';
import { BookletOptions, createBooklet, parsePages } from './booklet';
import type BookletMaker from './main';

const PAPER_NAMES: Record<BookletOptions['paper'], string> = {
	A3: 'A3',
	A4: 'A4',
	Tabloid: 'Tabloid (11 × 17 in)',
	Legal: 'Legal (8.5 × 14 in)',
	Letter: 'Letter (8.5 × 11 in)',
};

const SIGNATURE_NAMES: Record<string, string> = { 0: 'All pages together' };
for (const size of [4, 8, 12, 16, 20, 24, 32])
	SIGNATURE_NAMES[size] = `${size}-page signatures`;

const SCALE_NAMES: Record<string, string> = {};
for (let percent = 70; percent <= 130; percent += 5)
	SCALE_NAMES[percent] = `${percent}%`;

export class BookletModal extends Modal {
	private options: BookletOptions;
	private pages = '';
	private source?: TFile | File;
	private pdf?: PDFDocument;

	private sourceSetting!: Setting;
	private summaryEl!: HTMLElement;
	private createButton!: ButtonComponent;

	constructor(
		private plugin: BookletMaker,
		file: TFile | null,
	) {
		super(plugin.app);
		this.options = { ...plugin.options };
		if (file?.extension === 'pdf') this.source = file;
	}

	onOpen() {
		const { contentEl, options } = this;
		this.setTitle('Create booklet');

		const fileInput = contentEl.createEl('input', {
			type: 'file',
			attr: { accept: '.pdf,application/pdf', hidden: true },
		});
		fileInput.addEventListener('change', () => {
			const file = fileInput.files?.[0];
			if (file) void this.load(file);
		});

		this.sourceSetting = new Setting(contentEl)
			.setName('PDF')
			.addButton((button) =>
				button.setButtonText('From vault').onClick(() => {
					new PdfSuggestModal(
						this.app,
						(file) => void this.load(file),
					).open();
				}),
			)
			.addButton((button) =>
				button.setButtonText('From device').onClick(() => {
					// Clear it first, so a file that was exported again can be chosen again.
					fileInput.value = '';
					fileInput.click();
				}),
			);

		const pagesSetting = new Setting(contentEl)
			.setName('Pages')
			.setDesc('Leave empty for all pages.');
		pagesSetting.addText((text) => {
			nameControl(pagesSetting, text.inputEl);
			text.setPlaceholder('1-8, 12').onChange((value) => {
				this.pages = value;
				this.update();
			});
		});

		this.addDropdown(
			'Paper',
			'The sheet you print on. Each page fills half of it.',
			PAPER_NAMES,
			options.paper,
			(value) => (options.paper = value as BookletOptions['paper']),
		);
		this.addDropdown(
			'Fold',
			'A long document folds better as several small groups of pages, called signatures.',
			SIGNATURE_NAMES,
			String(options.signature),
			(value) => (options.signature = Number(value)),
		);
		this.addDropdown(
			'Double-sided printing',
			'Choose the same setting when you print.',
			{ long: 'Flip on long edge', short: 'Flip on short edge' },
			options.flip,
			(value) => (options.flip = value as BookletOptions['flip']),
		);
		this.addDropdown(
			'Binding',
			'Use the right edge for languages read from right to left.',
			{ left: 'Left edge', right: 'Right edge' },
			options.binding,
			(value) => (options.binding = value as BookletOptions['binding']),
		);
		this.addDropdown(
			'Scale',
			'100% fills half of the sheet. Go lower if your printer cuts off the edges.',
			SCALE_NAMES,
			String(Math.round(options.scale * 100)),
			(value) => (options.scale = Number(value) / 100),
		);
		this.addDropdown(
			'Page numbers',
			'Added in the bottom margin, counting from the first page of the booklet.',
			{
				none: 'None',
				all: 'On every page',
				'skip-cover': 'On every page except the cover',
			},
			options.numbering,
			(value) =>
				(options.numbering = value as BookletOptions['numbering']),
		);

		this.summaryEl = contentEl.createEl('p', { attr: { role: 'status' } });

		new Setting(contentEl).addButton((button) => {
			this.createButton = button
				.setButtonText('Create booklet')
				.setCta()
				.onClick(() => void this.create());
		});

		if (this.source) void this.load(this.source);
		else this.update();
	}

	onClose() {
		this.contentEl.empty();
	}

	private addDropdown(
		name: string,
		description: string,
		choices: Record<string, string>,
		value: string,
		onChange: (value: string) => void,
	) {
		const setting = new Setting(this.contentEl)
			.setName(name)
			.setDesc(description);
		setting.addDropdown((dropdown) => {
			nameControl(setting, dropdown.selectEl);
			dropdown
				.addOptions(choices)
				.setValue(value)
				.onChange((value) => {
					onChange(value);
					this.update();
				});
		});
	}

	/** Read the chosen PDF and show how it will be laid out. */
	private async load(source: TFile | File) {
		this.source = source;
		this.pdf = undefined;
		this.update('Reading the PDF…');
		try {
			const data =
				source instanceof TFile
					? await this.app.vault.readBinary(source)
					: await source.arrayBuffer();
			const pdf = await PDFDocument.load(data);
			pdf.getPages();
			// Ignore the result if another PDF was chosen in the meantime.
			if (this.source !== source) return;
			this.pdf = pdf;
			this.update();
		} catch (error) {
			if (this.source !== source) return;
			this.update(
				error instanceof EncryptedPDFError
					? 'This PDF is protected. Save a copy without the password, then choose that copy.'
					: 'This PDF can’t be read. It may be damaged. Try exporting it again.',
			);
		}
	}

	private selectedPages(): number[] | undefined {
		return this.pdf && parsePages(this.pages, this.pdf.getPageCount());
	}

	/** Refresh the file name, the summary, and the button. */
	private update(message?: string) {
		this.sourceSetting.setDesc(this.source?.name ?? 'No PDF chosen yet.');
		const pages = this.selectedPages();
		this.createButton.setDisabled(!pages);
		if (message) this.summaryEl.setText(message);
		else if (pages)
			this.summaryEl.setText(summarize(pages.length, this.options));
		else if (this.pdf) {
			this.summaryEl.setText(
				`Use page numbers from 1 to ${this.pdf.getPageCount()}, such as 1-8, 12.`,
			);
		}
	}

	private async create() {
		const { app, options, pdf, plugin, source } = this;
		const pages = this.selectedPages();
		if (!pdf || !pages || !source) return;

		this.createButton.setDisabled(true).setButtonText('Creating…');
		try {
			const booklet = await createBooklet(pdf, pages, options);
			const path = await app.fileManager.getAvailablePathForAttachment(
				source.name.replace(/\.pdf$/i, '') + ' booklet.pdf',
				source instanceof TFile ? source.path : undefined,
			);
			const file = await app.vault.createBinary(
				path,
				new Uint8Array(booklet).buffer,
			);

			plugin.options = options;
			await plugin.saveData(options);
			this.close();
			await app.workspace.getLeaf('tab').openFile(file);
			new Notice(
				`Created ${file.path}.\nPrint at actual size, double-sided, flipped on the ${options.flip} edge.`,
				10000,
			);
		} catch (error) {
			console.error('Booklet Maker:', error);
			this.createButton
				.setDisabled(false)
				.setButtonText('Create booklet');
			this.update(
				'The booklet could not be created. Try exporting the PDF again.',
			);
		}
	}
}

class PdfSuggestModal extends FuzzySuggestModal<TFile> {
	emptyStateText = 'No PDFs found in this vault.';

	constructor(
		app: App,
		private onChoose: (file: TFile) => void,
	) {
		super(app);
		this.setPlaceholder('Choose a PDF');
	}

	/** All PDFs, newest first. */
	getItems() {
		return this.app.vault
			.getFiles()
			.filter((file) => file.extension === 'pdf')
			.sort((a, b) => b.stat.mtime - a.stat.mtime);
	}

	getItemText(file: TFile) {
		return file.path;
	}

	onChooseItem(file: TFile) {
		this.onChoose(file);
	}
}

/** Connect a control to the name of its setting, so screen readers announce it. */
function nameControl(setting: Setting, controlEl: HTMLElement) {
	setting.nameEl.id =
		'booklet-maker-' + setting.nameEl.getText().replace(/\W+/g, '-');
	controlEl.setAttribute('aria-labelledby', setting.nameEl.id);
}

/** For example: "20 pages on 6 sheets of A3, in 3 signatures. 4 blank pages at the end." */
function summarize(pageCount: number, options: BookletOptions): string {
	const size = options.signature || Math.ceil(pageCount / 4) * 4;
	const signatures = Math.ceil(pageCount / size);
	const sheets = (signatures * size) / 4;
	const blanks = signatures * size - pageCount;
	return (
		`${count(pageCount, 'page')} on ${count(sheets, 'sheet')} of ${options.paper}` +
		(signatures > 1 ? `, in ${signatures} signatures. ` : '. ') +
		(blanks
			? `${count(blanks, 'blank page')} at the end.`
			: 'No blank pages.')
	);
}

function count(number: number, noun: string) {
	return `${number} ${noun}${number === 1 ? '' : 's'}`;
}
