import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown, Check, RotateCcw, Save } from 'lucide-react';
import type { RoiDefaults, WebinarProject } from '../types';
import { INCOME_MODELS } from '../data/flagshipWebinar';

interface LiveDemoRoiTabProps {
  webinar: WebinarProject;
  onSaveRoiDefaults: (roi: RoiDefaults) => Promise<void> | void;
}

type SortKey = 'name' | 'grossMarginPct' | 'scalabilityScore';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

export function LiveDemoRoiTab({ webinar, onSaveRoiDefaults }: LiveDemoRoiTabProps) {
  const [roi, setRoi] = useState<RoiDefaults>(webinar.roiDefaults);
  const [sortKey, setSortKey] = useState<SortKey>('grossMarginPct');
  const [sortDesc, setSortDesc] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  const metrics = useMemo(() => {
    const units = Math.round(roi.monthlyTraffic * (roi.conversionRate / 100));
    const grossRevenue = units * roi.offerPrice;
    const totalFulfillment = units * roi.fulfillmentCostPerUnit;
    const platformFees = grossRevenue * (roi.platformFeePercent / 100);
    const contributionMargin = grossRevenue - totalFulfillment - platformFees;
    const totalCost = roi.adSpend + totalFulfillment + platformFees;
    const netProfit = grossRevenue - totalCost;
    const roiPct = totalCost > 0 ? (netProfit / totalCost) * 100 : 0;
    const roas = roi.adSpend > 0 ? grossRevenue / roi.adSpend : 0;
    const unitFee = roi.offerPrice * (roi.platformFeePercent / 100);
    const unitContribution = roi.offerPrice - roi.fulfillmentCostPerUnit - unitFee;
    const breakEvenUnits = unitContribution > 0 ? Math.ceil(roi.adSpend / unitContribution) : null;
    const netMarginPct = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;
    const cac = units > 0 ? roi.adSpend / units : 0;

    return {
      units,
      grossRevenue,
      totalFulfillment,
      platformFees,
      contributionMargin,
      totalCost,
      netProfit,
      roiPct,
      roas,
      unitContribution,
      breakEvenUnits,
      netMarginPct,
      cac,
    };
  }, [roi]);

  const breakdownData = [
    { name: 'Revenue', value: Math.round(metrics.grossRevenue), fill: '#1D4ED8' },
    { name: 'Ad Spend', value: Math.round(roi.adSpend), fill: '#64748B' },
    { name: 'Fulfillment', value: Math.round(metrics.totalFulfillment), fill: '#94A3B8' },
    { name: 'Fees', value: Math.round(metrics.platformFees), fill: '#CBD5E1' },
    {
      name: 'Net Profit',
      value: Math.round(metrics.netProfit),
      fill: metrics.netProfit >= 0 ? '#16A34A' : '#DC2626',
    },
  ];

  const sortedModels = useMemo(() => {
    const arr = [...INCOME_MODELS];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else cmp = a[sortKey] - b[sortKey];
      return sortDesc ? -cmp : cmp;
    });
    return arr;
  }, [sortKey, sortDesc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDesc((d) => !d);
    else {
      setSortKey(key);
      setSortDesc(key !== 'name');
    }
  };

  const applyPreset = (preset: 'baseline' | 'ad-spike' | 'cro-boost' | 'low-ticket') => {
    if (preset === 'baseline') setRoi(webinar.roiDefaults);
    if (preset === 'ad-spike') {
      setRoi({ ...webinar.roiDefaults, adSpend: Math.round(webinar.roiDefaults.adSpend * 1.35) });
    }
    if (preset === 'cro-boost') {
      setRoi({
        ...webinar.roiDefaults,
        conversionRate: Number((webinar.roiDefaults.conversionRate + 0.8).toFixed(1)),
      });
    }
    if (preset === 'low-ticket') {
      setRoi({
        monthlyTraffic: 20000,
        conversionRate: 3.1,
        offerPrice: 29,
        adSpend: 4500,
        fulfillmentCostPerUnit: 2,
        platformFeePercent: 5,
      });
    }
  };

  const handleSave = async () => {
    await onSaveRoiDefaults(roi);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const setField = (key: keyof RoiDefaults, val: number) => {
    setRoi((prev) => ({ ...prev, [key]: Number.isFinite(val) ? val : 0 }));
  };

  return (
    <div className="space-y-8">
      {/* Live ROI Dashboard Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold font-display text-slate-900">
            Live ROI & Profit Demonstration
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Every formula visible — adjust inputs live during your webinar screen share.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="w-3.5 h-3.5" />
              Defaults saved
            </span>
          )}
          <button
            type="button"
            onClick={() => applyPreset('baseline')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            Save Defaults
          </button>
        </div>
      </div>

      {/* Stress Test Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 mr-1">Live scenarios:</span>
        {[
          { id: 'baseline', label: 'Baseline Model' },
          { id: 'ad-spike', label: 'Stress Test: Ad Costs +35%' },
          { id: 'cro-boost', label: 'Lift: Conversion +0.8%' },
          { id: 'low-ticket', label: 'Low-Ticket ($29 Offer)' },
        ].map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id as 'baseline' | 'ad-spike' | 'cro-boost' | 'low-ticket')}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* KPI Output Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Gross Revenue</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {usd.format(metrics.grossRevenue)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {metrics.units.toLocaleString()} sales · {metrics.roas.toFixed(2)}× ROAS
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Net Profit</div>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              metrics.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {usd.format(metrics.netProfit)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {metrics.netMarginPct.toFixed(1)}% net margin
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">True ROI</div>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              metrics.roiPct >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {metrics.roiPct >= 0 ? '+' : ''}
            {metrics.roiPct.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            Total cost: {usd.format(metrics.totalCost)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Break-Even Volume</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.breakEvenUnits !== null ? `${metrics.breakEvenUnits} sales` : 'N/A'}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            Unit profit: {usd.format(metrics.unitContribution)} · CAC: {usd.format(metrics.cac)}
          </div>
        </div>
      </div>

      {/* Sliders + Breakdown Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Controls */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h3 className="text-sm font-semibold font-display text-slate-900">
            Interactive Model Variables
          </h3>

          {[
            {
              key: 'monthlyTraffic' as const,
              label: 'Monthly Visitors',
              min: 500,
              max: 100000,
              step: 500,
              fmt: (v: number) => v.toLocaleString(),
            },
            {
              key: 'conversionRate' as const,
              label: 'Conversion Rate (%)',
              min: 0.2,
              max: 10,
              step: 0.1,
              fmt: (v: number) => `${v.toFixed(1)}%`,
            },
            {
              key: 'offerPrice' as const,
              label: 'Offer Price (USD)',
              min: 10,
              max: 2500,
              step: 5,
              fmt: (v: number) => usd.format(v),
            },
            {
              key: 'adSpend' as const,
              label: 'Monthly Ad Spend (USD)',
              min: 0,
              max: 50000,
              step: 100,
              fmt: (v: number) => usd.format(v),
            },
            {
              key: 'fulfillmentCostPerUnit' as const,
              label: 'Fulfillment Cost / Unit (USD)',
              min: 0,
              max: 500,
              step: 1,
              fmt: (v: number) => usd.format(v),
            },
            {
              key: 'platformFeePercent' as const,
              label: 'Payment & Platform Fee (%)',
              min: 0,
              max: 30,
              step: 0.5,
              fmt: (v: number) => `${v.toFixed(1)}%`,
            },
          ].map((item) => (
            <div key={item.key}>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor={`roi-${item.key}`} className="font-medium text-slate-700">
                  {item.label}
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {item.fmt(roi[item.key])}
                </span>
              </div>
              <input
                id={`roi-${item.key}`}
                type="range"
                min={item.min}
                max={item.max}
                step={item.step}
                value={roi[item.key]}
                onChange={(e) => setField(item.key, Number(e.target.value))}
                className="w-full accent-blue-700 cursor-pointer"
              />
            </div>
          ))}
        </div>

        {/* Chart + Transparent Formula Ledger */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h3 className="text-sm font-semibold font-display text-slate-900 mb-4">
              Revenue, Cost & Net Profit Breakdown
            </h3>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={breakdownData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `$${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [usd.format(Number(val)), 'Amount']}
                    contentStyle={{
                      borderRadius: 8,
                      borderColor: '#E2E8F0',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={56}>
                    {breakdownData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Transparent Formulas */}
          <div className="border-t border-slate-100 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono tabular-nums text-slate-600">
            <div>
              <span className="text-slate-400">Gross Rev = </span>
              {metrics.units} × {usd.format(roi.offerPrice)} ={' '}
              <span className="text-slate-900 font-semibold">{usd.format(metrics.grossRevenue)}</span>
            </div>
            <div>
              <span className="text-slate-400">Fees = </span>
              {roi.platformFeePercent}% × {usd.format(metrics.grossRevenue)} ={' '}
              <span className="text-slate-900 font-semibold">{usd.format(metrics.platformFees)}</span>
            </div>
            <div>
              <span className="text-slate-400">Total Costs = </span>
              {usd.format(roi.adSpend)} + {usd.format(metrics.totalFulfillment)} + {usd.format(metrics.platformFees)}
            </div>
            <div>
              <span className="text-slate-400">ROI = </span>
              ({usd.format(metrics.netProfit)} ÷ {usd.format(metrics.totalCost)}) × 100 ={' '}
              <span className="text-slate-900 font-semibold">{metrics.roiPct.toFixed(1)}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Online Income Model Comparator */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold font-display text-slate-900">
              Online Income Model Comparison
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare typical startup capital, gross margin, scalability, and primary risk across 6 digital business models.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12">
          <div className="xl:col-span-8 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="px-5 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Income Model
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">Startup Cost</th>
                  <th className="px-4 py-3 whitespace-nowrap">First Dollar</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('grossMarginPct')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto"
                    >
                      Margin
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('scalabilityScore')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto"
                    >
                      Scale (1–10)
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-5 py-3">Primary Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {sortedModels.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 whitespace-nowrap">{m.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5 max-w-xs">{m.bestFor}</div>
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {m.startupCost}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700 whitespace-nowrap">
                      {m.timeToFirstDollar}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {m.grossMarginPct}%
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700">
                      {m.scalabilityScore}/10
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 max-w-[230px] leading-snug">
                      {m.keyRisk}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="xl:col-span-4 border-t xl:border-t-0 xl:border-l border-slate-200 p-5 flex flex-col justify-center">
            <div className="text-xs font-medium text-slate-500 mb-3">Gross Margin % by Model</div>
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={sortedModels.map((m) => ({
                    name: m.name.split(' ')[0],
                    margin: m.grossMarginPct,
                  }))}
                  layout="vertical"
                  margin={{ top: 4, right: 18, left: 6, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={76}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`${val}%`, 'Gross Margin']}
                    contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }}
                  />
                  <Bar dataKey="margin" fill="#1D4ED8" radius={[0, 4, 4, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
