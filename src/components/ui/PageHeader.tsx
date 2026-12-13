import React from "react";

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

/** The title block at the top of every page: serif title, one line of context, actions on the right. */
export function PageHeader({ title, description, actions, className = "" }: PageHeaderProps) {
  return (
    <header className={`mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line pb-6 ${className}`}>
      <div className="min-w-0">
        <h1 className="font-serif text-[28px] font-normal leading-[1.1] tracking-[-0.01em] text-ink sm:text-[34px]">
          {title}
        </h1>
        {description && <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export default PageHeader;
