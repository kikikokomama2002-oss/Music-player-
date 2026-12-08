package com.cadence.studio;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

public class CadenceCompactWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        appWidgetManager.updateAppWidget(appWidgetIds, CadenceWidgetState.buildCompactViews(context));
    }

    @Override
    public void onEnabled(Context context) {
        super.onEnabled(context);
        CadenceWidgetState.pushAllWidgets(context);
    }
}
