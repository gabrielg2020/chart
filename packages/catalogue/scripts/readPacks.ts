import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** File path of every icon in a pack, by the name the tables use. */
export type PackFiles = Map<string, string>;

export interface Packs {
	awsServices: PackFiles;
	awsResources: PackFiles;
	awsGeneral: { light: PackFiles; dark: PackFiles };
	awsGroups: PackFiles;
	awsCategories: PackFiles;
	gcpCore: PackFiles;
	gcpCategories: PackFiles;
	gcpLegacy: PackFiles;
}

function findSvgs(folder: string, pathPattern: RegExp): string[] {
	return readdirSync(folder, { recursive: true, encoding: 'utf8' })
		.filter(
			(path) => path.endsWith('.svg') && !path.includes('__MACOSX') && pathPattern.test(`/${path}`),
		)
		.sort()
		.map((path) => join(folder, path));
}

/** The first capture group of `namePattern` is the name. The first of two files with one name wins. */
function collect(folder: string, namePattern: RegExp): PackFiles {
	const files: PackFiles = new Map();
	for (const path of findSvgs(folder, namePattern)) {
		const name = path.match(namePattern)?.[1]?.trim();
		if (name && !files.has(name)) {
			files.set(name, path);
		}
	}
	if (files.size === 0) {
		throw new Error(`No icons matching ${namePattern} in ${folder}`);
	}
	return files;
}

export function readPacks(root: string): Packs {
	const aws = join(root, 'aws');
	return {
		awsServices: collect(aws, /Arch_[^/]+\/64\/Arch_([^/]+)_64\.svg$/),
		awsResources: collect(aws, /Res_(?!General)[^/]+\/Res_([^/]+)_48\.svg$/),
		awsGeneral: {
			light: collect(aws, /Res_48_Light\/Res_([^/]+)_48_Light\.svg$/),
			dark: collect(aws, /Res_48_Dark\/Res_([^/]+)_48_Dark\.svg$/),
		},
		awsGroups: collect(aws, /Architecture-Group-Icons[^/]*\/([^/]+)\.svg$/),
		awsCategories: collect(aws, /Arch-Category_64\/Arch-Category_([^/]+)_64\.svg$/),
		gcpCore: collect(join(root, 'gcp-core'), /\/([^/]+)\/SVG\/[^/]+\.svg$/),
		gcpCategories: collect(join(root, 'gcp-cat'), /\/([^/]+)\/SVG\/[^/]+\.svg$/),
		gcpLegacy: collect(join(root, 'gcp-legacy'), /\/([^/]+)\/\1\.svg$/),
	};
}
