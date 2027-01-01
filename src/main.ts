import { Plugin, TFile } from 'obsidian';
import type { BookletOptions } from './booklet';
import { BookletModal } from './modal';

const DEFAULT_OPTIONS: BookletOptions = {
	paper: 'A3',
	signature: 0,
	flip: 'long',
	binding: 'left',
	scale: 1,
	numbering: 'none',
};

export default class BookletMaker extends Plugin {
	/** The choices made last time. */
	options: BookletOptions = DEFAULT_OPTIONS;

	async onload() {
		this.options = {
			...DEFAULT_OPTIONS,
			...((await this.loadData()) as Partial<BookletOptions> | null),
		};

		this.addCommand({
			id: 'create',
			name: 'Create booklet from PDF',
			callback: () =>
				new BookletModal(
					this,
					this.app.workspace.getActiveFile(),
				).open(),
		});

		this.registerEvent(
			this.app.workspace.on('file-menu', (menu, file) => {
				if (!(file instanceof TFile) || file.extension !== 'pdf')
					return;
				menu.addItem((item) =>
					item
						.setTitle('Create booklet')
						.setIcon('book-open')
						.onClick(() => new BookletModal(this, file).open()),
				);
			}),
		);
	}
}
