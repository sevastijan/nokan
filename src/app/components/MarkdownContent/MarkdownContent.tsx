// src/app/components/MarkdownContent/MarkdownContent.tsx
import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';

interface MarkdownContentProps {
     content: string;
     onImageClick?: (url: string) => void;
}

// Mention component - highlighted @username
const Mention = ({ name }: { name: string }) => (
     <span className="inline-flex items-center rounded-md bg-accent/15 px-1.5 py-0.5 text-xs font-medium text-accent-text">@{name}</span>
);

const isHtml = (text: string) => /<[a-z][\s\S]*>/i.test(text);

const HtmlContent = ({ content, onImageClick }: MarkdownContentProps) => {
     // Process mention tags in HTML: <span data-mention="Name">@{Name}</span> → styled mention
     const processedHtml = content
          .replace(/@\{([^}]+)\}/g, '<span class="inline-flex items-center rounded-md bg-accent/15 px-1.5 py-0.5 text-xs font-medium text-accent-text">@$1</span>');

     return (
          <div
               className="prose prose-sm max-w-none prose-invert prose-headings:text-gray-100 prose-p:text-gray-300 prose-a:text-accent-text prose-a:underline hover:prose-a:text-accent-text prose-strong:text-gray-100 prose-em:text-gray-200 prose-code:text-accent-text prose-code:bg-gray-800 prose-code:px-1 prose-code:rounded prose-pre:bg-gray-900 prose-pre:p-0 prose-blockquote:border-l-accent prose-blockquote:text-gray-400 prose-li:text-gray-300 [&_p]:my-0 [&_p]:leading-relaxed [&_img]:max-w-full [&_img]:rounded-lg [&_img]:cursor-pointer [&_img]:hover:opacity-90 [&_img]:transition-opacity [&_img]:mt-2 [&_img]:mb-3 [&_img]:shadow-md"
               onClick={(e) => {
                    const target = e.target as HTMLElement;
                    if (target.tagName === 'IMG' && onImageClick) {
                         onImageClick((target as HTMLImageElement).src);
                    }
               }}
               dangerouslySetInnerHTML={{ __html: processedHtml }}
          />
     );
};

const MarkdownContent = ({ content, onImageClick }: MarkdownContentProps) => {
     if (isHtml(content)) {
          return <HtmlContent content={content} onImageClick={onImageClick} />;
     }

     return (
          <div className="prose prose-sm max-w-none prose-invert prose-headings:text-gray-100 prose-p:text-gray-300 prose-a:text-accent-text prose-a:underline hover:prose-a:text-accent-text prose-strong:text-gray-100 prose-em:text-gray-200 prose-code:text-accent-text prose-code:bg-gray-800 prose-code:px-1 prose-code:rounded prose-pre:bg-gray-900 prose-pre:p-0 prose-blockquote:border-l-accent prose-blockquote:text-gray-400 prose-li:text-gray-300 prose-table:text-gray-300">
               <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkBreaks]}
                    components={{
                         // Custom image renderer - clickable preview
                         img: (props) => {
                              const src = typeof props.src === 'string' ? props.src : '';
                              const alt = typeof props.alt === 'string' ? props.alt : 'image';
                              return (
                                   // eslint-disable-next-line @next/next/no-img-element
                                   <img
                                        src={src}
                                        alt={alt}
                                        className="max-w-full rounded-lg cursor-pointer hover:opacity-90 transition-opacity mt-3 mb-4 shadow-md"
                                        onClick={() => src && onImageClick?.(src)}
                                   />
                              );
                         },

                         // Links open in new tab
                         a: (props) => (
                              <a href={props.href || '#'} target="_blank" rel="noopener noreferrer" className="text-accent-text underline hover:text-accent-text transition">
                                   {props.children}
                              </a>
                         ),

                         // Override text elements to inject mention highlighting
                         p: ({ children }) => <p className="mb-3">{renderWithMentions(children)}</p>,
                         li: ({ children }) => <li className="ml-6 mb-1">{renderWithMentions(children)}</li>,
                         blockquote: ({ children }) => <blockquote className="border-l-4 border-accent pl-4 italic my-4">{renderWithMentions(children)}</blockquote>,
                         h1: ({ children }) => <h1 className="text-2xl font-bold mt-6 mb-3">{renderWithMentions(children)}</h1>,
                         h2: ({ children }) => <h2 className="text-xl font-bold mt-5 mb-2">{renderWithMentions(children)}</h2>,
                         h3: ({ children }) => <h3 className="text-lg font-bold mt-4 mb-2">{renderWithMentions(children)}</h3>,
                    }}
               >
                    {content}
               </ReactMarkdown>
          </div>
     );
};

const renderWithMentions = (node: React.ReactNode): React.ReactNode => {
     if (typeof node === 'string') {
          const fullMentionRegex = /@\{([^}]+)\}/g;
          const parts = node.split(fullMentionRegex);

          if (parts.length > 1) {
               return parts.map((part, i) => {
                    if (i % 2 === 1) {
                         return <Mention key={i} name={part.trim()} />;
                    }
                    return fallbackMention(part);
               });
          }

          return fallbackMention(node);
     }

     if (Array.isArray(node)) {
          return node.map((child, i) => <React.Fragment key={i}>{renderWithMentions(child)}</React.Fragment>);
     }

     if (React.isValidElement(node)) {
          const element = node as React.ReactElement<{ children?: React.ReactNode }>;
          if ('children' in element.props) {
               return React.cloneElement(element, {}, renderWithMentions(element.props.children));
          }
     }

     return node;
};

// Fallback dla starych mentionów @nazwa (bez nawiasów)
const fallbackMention = (text: string) => {
     const simpleRegex = /@([\p{L}\p{N}_-]+)/gu;
     const parts = text.split(simpleRegex);

     if (parts.length === 1) return text;

     return parts.map((part, i) => {
          if (i % 2 === 1) {
               return <Mention key={i} name={part} />;
          }
          return part;
     });
};

export default MarkdownContent;
