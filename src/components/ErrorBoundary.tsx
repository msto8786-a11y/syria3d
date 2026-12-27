import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'حدث خطأ غير متوقع' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center bg-[#0e131a] p-6 text-right text-[#f5f2eb]" dir="rtl">
          <div className="max-w-md rounded-xl border border-amber-500/30 bg-[#151c26] p-6 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-amber-400">تعذر إتمام العملية</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              حدث خلل تقني أثناء الاتصال بقاعدة البيانات أو محرك العرض ثلاثي الأبعاد.
            </p>
            <p className="mt-3 rounded-lg bg-black/30 p-3 text-xs text-slate-400 break-words" dir="ltr">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
            >
              إعادة تحميل الموقع
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
