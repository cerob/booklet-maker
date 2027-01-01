import {
	Duplex,
	PDFDocument,
	PDFName,
	PDFObjectCopier,
	PDFPage,
	PDFPageEmbedder,
	PDFRef,
	PDFStream,
	PrintScaling,
	StandardFonts,
	concatTransformationMatrix,
	drawObject,
	popGraphicsState,
	pushGraphicsState,
} from '@cantoo/pdf-lib';

/** Sheet sizes in points, short side first. */
export const PAPER = {
	A3: [841.89, 1190.55],
	A4: [595.28, 841.89],
	Tabloid: [792, 1224],
	Legal: [612, 1008],
	Letter: [612, 792],
} as const;

export interface BookletOptions {
	paper: keyof typeof PAPER;
	/** Pages folded together, a multiple of 4. Use 0 to fold the whole document as one. */
	signature: number;
	flip: 'long' | 'short';
	binding: 'left' | 'right';
	/** 1 makes each page fill its half of the sheet. */
	scale: number;
	numbering: 'none' | 'all' | 'skip-cover';
}

type Matrix = [number, number, number, number, number, number];

/** A source page, ready to be drawn with its bottom left corner at 0, 0. */
interface Artwork {
	ref: PDFRef;
	width: number;
	height: number;
}

/**
 * Work out which pages share each side of each sheet, as [left, right] pairs.
 * Sides alternate front, back, front, back. A blank page is undefined.
 */
export function arrangePages<T>(
	pages: T[],
	{ signature, binding }: Pick<BookletOptions, 'signature' | 'binding'>,
): [T | undefined, T | undefined][] {
	const size = signature || Math.ceil(pages.length / 4) * 4;
	const sides: [T | undefined, T | undefined][] = [];
	for (let start = 0; start < pages.length; start += size) {
		for (let i = 0; i < size / 2; i++) {
			const early = pages[start + i];
			const late = pages[start + size - 1 - i];
			// The earlier page goes on the right of a front and on the left of a back.
			const earlyOnRight = (i % 2 === 0) === (binding === 'left');
			sides.push(earlyOnRight ? [late, early] : [early, late]);
		}
	}
	return sides;
}

/** Read a list such as "1-4, 7, 9-". Returns undefined if it makes no sense for this document. */
export function parsePages(
	text: string,
	pageCount: number,
): number[] | undefined {
	const pages: number[] = [];
	for (const part of (text.trim() || '-').split(',')) {
		const match = /^(\d*)\s*(?:(-)\s*(\d*))?$/.exec(part.trim());
		if (!match || !match[0]) return undefined;
		const first = Number(match[1] || 1);
		const last = match[2] ? Number(match[3] || pageCount) : first;
		if (first < 1 || last > pageCount || first > last) return undefined;
		for (let page = first; page <= last; page++) pages.push(page);
	}
	return pages;
}

/** Create the booklet from the given page numbers, which count from 1. */
export async function createBooklet(
	source: PDFDocument,
	pageNumbers: number[],
	options: BookletOptions,
): Promise<Uint8Array> {
	const booklet = await PDFDocument.create();
	const copier = PDFObjectCopier.for(source.context, booklet.context);
	const font = await booklet.embedFont(StandardFonts.Helvetica);

	const artwork: (Artwork | undefined)[] = [];
	for (const number of pageNumbers) {
		artwork.push(await copyArtwork(source.getPage(number - 1), copier));
	}

	const [short, long] = PAPER[options.paper];
	arrangePages(artwork, options).forEach((side, index) => {
		const sheet = booklet.addPage(
			options.flip === 'long' ? [short, long] : [long, short],
		);
		if (options.flip === 'long') {
			// Fronts and backs turn opposite ways, so flipping on the long edge lines them up.
			const turn: Matrix =
				index % 2 === 0
					? [0, 1, -1, 0, short, 0]
					: [0, -1, 1, 0, 0, long];
			sheet.pushOperators(concatTransformationMatrix(...turn));
		}
		side.forEach((page, half) => {
			if (!page) return;
			const scale =
				options.scale *
				Math.min(long / 2 / page.width, short / page.height);
			// Both pages touch the fold and are centered top to bottom.
			const x = long / 2 - (half === 0 ? page.width * scale : 0);
			const y = (short - page.height * scale) / 2;
			sheet.pushOperators(
				pushGraphicsState(),
				concatTransformationMatrix(scale, 0, 0, scale, x, y),
				drawObject(sheet.node.newXObject('Page', page.ref)),
				popGraphicsState(),
			);

			const number = artwork.indexOf(page) + 1;
			if (
				options.numbering === 'none' ||
				(options.numbering === 'skip-cover' && number === 1)
			)
				return;
			// Center the number in the bottom margin, on the part of the page that fits the sheet.
			const text = String(number);
			const size = short * 0.014;
			const center = Math.min(page.width * scale, long / 2) / 2;
			sheet.drawText(text, {
				x:
					long / 2 +
					(half === 0 ? -center : center) -
					font.widthOfTextAtSize(text, size) / 2,
				y: Math.max(y, 0) + short * 0.02,
				size,
				font,
			});
		});
	});

	// Keep hidden layers hidden.
	const layers = source.catalog.get(PDFName.of('OCProperties'));
	if (layers)
		booklet.catalog.set(PDFName.of('OCProperties'), copier.copy(layers));

	// Suggest the right print settings to PDF readers that support it.
	const preferences = booklet.catalog.getOrCreateViewerPreferences();
	preferences.setPrintScaling(PrintScaling.None);
	preferences.setDuplex(
		options.flip === 'long'
			? Duplex.DuplexFlipLongEdge
			: Duplex.DuplexFlipShortEdge,
	);

	return booklet.save();
}

/** Copy what is printed on a page. Returns undefined for a page with nothing on it. */
async function copyArtwork(
	page: PDFPage,
	copier: PDFObjectCopier,
): Promise<Artwork | undefined> {
	if (!page.node.Contents()) return undefined;

	const { left, bottom, right, top } = visibleArea(page);

	// Move the visible corner to 0, 0 and apply the page's own rotation.
	const angle = ((page.getRotation().angle % 360) + 360) % 360;
	const matrix: Matrix =
		angle === 90
			? [0, -1, 1, 0, -bottom, right]
			: angle === 180
				? [-1, 0, 0, -1, right, top]
				: angle === 270
					? [0, 1, -1, 0, top, -left]
					: [1, 0, 0, 1, -left, -bottom];

	const { context } = page.doc;
	const embedder = await PDFPageEmbedder.for(
		page.node,
		{ left, bottom, right, top },
		matrix,
	);
	const ref = await embedder.embedIntoContext(context);

	// Transparency settings live on the page, so carry them over too.
	const group = page.node.get(PDFName.of('Group'));
	if (group)
		context.lookup(ref, PDFStream).dict.set(PDFName.of('Group'), group);

	const sideways = angle % 180 !== 0;
	return {
		ref: copier.copy(ref),
		width: sideways ? top - bottom : right - left,
		height: sideways ? right - left : top - bottom,
	};
}

/** The crop box, limited to the page itself. */
function visibleArea(page: PDFPage) {
	const media = page.getMediaBox();
	const crop = page.getCropBox();
	const left = Math.max(media.x, crop.x);
	const bottom = Math.max(media.y, crop.y);
	const right = Math.min(media.x + media.width, crop.x + crop.width);
	const top = Math.min(media.y + media.height, crop.y + crop.height);
	if (left < right && bottom < top) return { left, bottom, right, top };
	// The two do not overlap, so ignore the crop box.
	return {
		left: media.x,
		bottom: media.y,
		right: media.x + media.width,
		top: media.y + media.height,
	};
}
