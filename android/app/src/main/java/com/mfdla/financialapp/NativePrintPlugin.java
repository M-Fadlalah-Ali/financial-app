package com.mfdla.financialapp;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * جسر الطباعة الأصلية (2.32.0 — جولة سلامة البيانات والتصدير).
 *
 * منفذ واحد: printHtml(html, jobName) — يصيغ المستند في WebView خفية
 * ثم يسلّمه لمدير طباعة أندرويد، فيطبع المستخدم أو يحفظ PDF عبر النظام.
 *
 * WebView واحدة تُعاد استعمالها بين الطبعات كي لا تتسرب الموارد،
 * وبسياق التطبيق (لا سياق النشاط) فلا يُحتجز نشاط ما عند إغلاقه.
 */
@CapacitorPlugin(name = "NativePrint")
public class NativePrintPlugin extends Plugin {

    private WebView printWebView;

    @PluginMethod
    public void printHtml(PluginCall call) {
        String html = call.getString("html");
        String jobName = call.getString("jobName", "Document");
        if (html == null || html.trim().isEmpty()) {
            call.reject("empty-html");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("activity-unavailable");
            return;
        }
        final String safeHtml = html;
        final String safeJob = jobName;
        final Activity safeActivity = activity;
        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                if (printWebView == null) {
                    printWebView = new WebView(
                        safeActivity.getApplicationContext());
                    printWebView.setLayoutParams(new ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT));
                }
                printWebView.setWebViewClient(new WebViewClient() {
                    private boolean handed = false;

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (handed) return;
                        handed = true;
                        PrintManager pm = (PrintManager) safeActivity
                                .getSystemService(Context.PRINT_SERVICE);
                        PrintDocumentAdapter adapter =
                                view.createPrintDocumentAdapter(safeJob);
                        pm.print(safeJob, adapter,
                                new PrintAttributes.Builder().build());
                    }
                });
                printWebView.loadDataWithBaseURL(null, safeHtml,
                        "text/html; charset=utf-8", "utf-8", null);
                // سلمت الطباعة للنظام؛ حصتها النهائية على الجهاز.
                call.resolve(new JSObject());
            } catch (Exception e) {
                call.reject("print-failed");
            }
        });
    }
}
