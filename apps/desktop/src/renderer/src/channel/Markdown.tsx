// Messages are Markdown. react-markdown builds React elements and never injects raw HTML, so what people and
// agents write cannot run in the page. Links open through the main process: pages in the system browser, files and
// folders of this computer in their own programs.
import { memo, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { isFile, isWeb, linkUrl } from './links';

function MessageLink({ href, children }: { href?: string | undefined; children?: ReactNode }) {
  const { t } = useTranslation();
  const [missing, setMissing] = useState(false);
  const open = async () => {
    if (!href) return;
    if (isWeb(href)) await window.rumpus.shell.openExternal(href);
    else if (isFile(href)) setMissing(!(await window.rumpus.shell.openFile(href)));
  };
  return (
    <>
      <a
        href={href}
        title={href}
        onClick={(e) => {
          e.preventDefault();
          void open();
        }}
      >
        {children}
      </a>
      {missing && (
        <span className="md-missing" role="alert">
          {t('errors.file_missing')}
        </span>
      )}
    </>
  );
}

const components: Components = {
  a: ({ href, children }) => <MessageLink href={href}>{children}</MessageLink>,
  img: ({ alt }) => <span className="md-img">[{alt || 'image'}]</span>,
};

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="md l-selectable">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} urlTransform={linkUrl} skipHtml>
        {text}
      </ReactMarkdown>
    </div>
  );
});
