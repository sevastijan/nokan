'use client';

import { X, FileIcon, ImageIcon } from 'lucide-react';
import { formatFileSize } from '../utils';

interface FileUploadPreviewProps {
	files: File[];
	onRemove: (index: number) => void;
}

const FileUploadPreview = ({ files, onRemove }: FileUploadPreviewProps) => {
	return (
		<div className="flex flex-wrap gap-2 mb-2">
			{files.map((file, idx) => {
				const isImage = file.type.startsWith('image/');

				return (
					<div
						key={`${file.name}-${idx}`}
						className="relative flex items-center gap-2 px-3 py-2 bg-bg-raised/60 border border-border/50 rounded-lg max-w-[200px]"
					>
						{isImage ? (
							<ImageIcon className="w-4 h-4 text-accent-text shrink-0" />
						) : (
							<FileIcon className="w-4 h-4 text-fg-muted shrink-0" />
						)}
						<div className="min-w-0">
							<p className="text-xs text-fg truncate">{file.name}</p>
							<p className="text-caption text-fg-subtle">{formatFileSize(file.size)}</p>
						</div>
						<button
							onClick={() => onRemove(idx)}
							className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-bg-active border border-border-control flex items-center justify-center text-fg-muted hover:text-fg transition cursor-pointer"
						>
							<X className="w-3 h-3" />
						</button>
					</div>
				);
			})}
		</div>
	);
};

export default FileUploadPreview;
