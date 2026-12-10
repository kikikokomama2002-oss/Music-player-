package com.cadence.studio;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

public class CadenceCompactWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        for (int appWidgetId : appWidgetIds) {
            Bundle opts = appWidgetManager.getAppWidgetOptions(appWidgetId);
            appWidgetManager.updateAppWidget(
                appWidgetId,
                CadenceWidgetState.buildCompactViews(context, opts)
            );
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        Bundle newOptions
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        appWidgetManager.updateAppWidget(
            appWidgetId,
            CadenceWidgetState.buildCompactViews(context, newOptions)
        );
    }

    @Override
    public void onEnabled(Context context) {
        super.onEnabled(context);
        CadenceWidgetState.pushAllWidgets(context);
    }
}
