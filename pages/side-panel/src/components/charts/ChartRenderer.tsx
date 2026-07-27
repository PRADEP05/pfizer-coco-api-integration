import { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import type { GraphPayload, GraphDataPoint } from '@extension/storage';
import TableRenderer from './TableRenderer';

interface ChartRendererProps {
  graph?: GraphPayload;
}

const W = 480;
const H = 320;
const M = { top: 40, right: 20, bottom: 64, left: 54 };
const IW = W - M.left - M.right;
const IH = H - M.top - M.bottom;

const PIE_COLORS = ['#4e79a7', '#f28e2b', '#59a14f', '#e15759', '#76b7b2', '#edc948', '#b07aa1', '#ff9da7'];
const LINE_COLOR = '#4472c4';

function fmtVal(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return v % 1 === 0 ? String(v) : parseFloat(v.toFixed(2)).toString();
}

export default function ChartRenderer({ graph }: ChartRendererProps) {
  // Route table type to the dedicated table renderer (no D3 / SVG needed).
  if (graph?.type === 'table') {
    return <TableRenderer graph={graph} />;
  }

  const ref = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const data: GraphDataPoint[] = Array.isArray(graph?.data) ? graph.data : [];
    const type = graph?.type ?? 'bar';
    const title = graph?.title ?? 'Visualization';

    const svg = d3.select(ref.current);
    svg.selectAll('*').remove();

    svg
      .append('text')
      .attr('x', W / 2)
      .attr('y', 22)
      .attr('text-anchor', 'middle')
      .attr('font-size', '13px')
      .attr('font-weight', 'bold')
      .attr('fill', '#333')
      .text(title);

    if (!data.length) {
      svg
        .append('text')
        .attr('x', W / 2)
        .attr('y', H / 2)
        .attr('text-anchor', 'middle')
        .attr('font-size', '11px')
        .attr('fill', '#888')
        .text('No visualization data returned by API.');
      return;
    }

    if (type === 'pie') {
      renderPie(svg, data);
    } else if (type === 'scatter') {
      const g = svg.append('g').attr('transform', `translate(${M.left},${M.top})`);
      renderScatter(g, data, graph?.xLabel, graph?.yLabel);
    } else {
      const g = svg.append('g').attr('transform', `translate(${M.left},${M.top})`);
      const minVal = Math.min(...data.map(d => d.value));
      const maxVal = Math.max(...data.map(d => d.value));
      const range = maxVal - minVal;
      // Zoom the y-axis when values are tightly clustered (e.g. satisfaction 4.0–4.8):
      // if range is < 25% of max, start from near the min instead of 0.
      const domainMin = (() => {
        if (minVal < 0) return minVal * 1.12;
        if (maxVal > 0 && range / maxVal < 0.25) return Math.max(0, minVal * 0.92);
        return 0;
      })();
      const yScale = d3
        .scaleLinear()
        .domain([domainMin, maxVal === domainMin ? maxVal + 1 : maxVal * 1.12])
        .range([IH, 0])
        .nice();

      addYAxis(g, yScale);

      if (type === 'area') renderArea(g, data, yScale);
      else if (type === 'line') renderLine(g, data, yScale);
      else renderBar(g, data, yScale);
    }
  }, [graph]);

  return <svg ref={ref} width={W} height={H} style={{ display: 'block', maxWidth: '100%' }} />;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function addYAxis(g: any, yScale: any) {
  const ticks = yScale.ticks(5);

  g.selectAll('.grid')
    .data(ticks)
    .enter()
    .append('line')
    .attr('x1', 0)
    .attr('x2', IW)
    .attr('y1', (d: number) => yScale(d))
    .attr('y2', (d: number) => yScale(d))
    .attr('stroke', '#e8eaed')
    .attr('stroke-width', 1);

  g.selectAll('.y-tick')
    .data(ticks)
    .enter()
    .append('text')
    .attr('class', 'y-tick')
    .attr('x', -8)
    .attr('y', (d: number) => yScale(d) + 4)
    .attr('text-anchor', 'end')
    .attr('font-size', '10px')
    .attr('fill', '#666')
    .text((d: number) => fmtVal(d));

  g.append('line')
    .attr('x1', 0).attr('x2', 0)
    .attr('y1', 0).attr('y2', IH)
    .attr('stroke', '#ccc').attr('stroke-width', 1);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function addXAxisLabels(g: any, data: GraphDataPoint[], xFn: (d: GraphDataPoint) => number) {
  const rotate = data.length > 6 || data.some(d => d.label.length > 6);

  g.append('line')
    .attr('x1', 0).attr('x2', IW)
    .attr('y1', IH).attr('y2', IH)
    .attr('stroke', '#ccc').attr('stroke-width', 1);

  const labels = g
    .selectAll('.x-lbl')
    .data(data)
    .enter()
    .append('text')
    .attr('class', 'x-lbl')
    .attr('x', xFn)
    .attr('y', IH + (rotate ? 8 : 16))
    .attr('font-size', '10px')
    .attr('fill', '#555')
    .text((d: GraphDataPoint) => d.label);

  if (rotate) {
    labels
      .attr('text-anchor', 'end')
      .attr('transform', (d: GraphDataPoint) => `rotate(-38, ${xFn(d)}, ${IH + 8})`);
  } else {
    labels.attr('text-anchor', 'middle');
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderLine(g: any, data: GraphDataPoint[], yScale: any) {
  const xScale = d3.scalePoint()
    .domain(data.map(d => d.label))
    .range([0, IW])
    .padding(0.5);

  const lineFn = d3.line()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .x((d: any) => xScale(d.label) ?? 0)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .y((d: any) => yScale(d.value));

  g.append('path')
    .datum(data)
    .attr('fill', 'none')
    .attr('stroke', LINE_COLOR)
    .attr('stroke-width', 2.5)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .attr('d', lineFn as any);

  g.selectAll('.dot')
    .data(data)
    .enter()
    .append('circle')
    .attr('cx', (d: GraphDataPoint) => xScale(d.label) ?? 0)
    .attr('cy', (d: GraphDataPoint) => yScale(d.value))
    .attr('r', 4.5)
    .attr('fill', LINE_COLOR)
    .attr('stroke', '#fff')
    .attr('stroke-width', 1.5);

  addXAxisLabels(g, data, d => xScale(d.label) ?? 0);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderArea(g: any, data: GraphDataPoint[], yScale: any) {
  const xScale = d3.scalePoint()
    .domain(data.map(d => d.label))
    .range([0, IW])
    .padding(0.5);

  const areaFn = d3.area()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .x((d: any) => xScale(d.label) ?? 0)
    .y0(IH)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .y1((d: any) => yScale(d.value));

  const lineFn = d3.line()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .x((d: any) => xScale(d.label) ?? 0)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .y((d: any) => yScale(d.value));

  g.append('path')
    .datum(data)
    .attr('fill', LINE_COLOR)
    .attr('fill-opacity', 0.18)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .attr('d', areaFn as any);

  g.append('path')
    .datum(data)
    .attr('fill', 'none')
    .attr('stroke', LINE_COLOR)
    .attr('stroke-width', 2.5)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .attr('d', lineFn as any);

  g.selectAll('.dot')
    .data(data)
    .enter()
    .append('circle')
    .attr('cx', (d: GraphDataPoint) => xScale(d.label) ?? 0)
    .attr('cy', (d: GraphDataPoint) => yScale(d.value))
    .attr('r', 4.5)
    .attr('fill', LINE_COLOR)
    .attr('stroke', '#fff')
    .attr('stroke-width', 1.5);

  addXAxisLabels(g, data, d => xScale(d.label) ?? 0);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderBar(g: any, data: GraphDataPoint[], yScale: any) {
  const xScale = d3.scaleBand()
    .domain(data.map(d => d.label))
    .range([0, IW])
    .padding(0.28);

  g.selectAll('rect')
    .data(data)
    .enter()
    .append('rect')
    .attr('x', (d: GraphDataPoint) => xScale(d.label) ?? 0)
    .attr('y', (d: GraphDataPoint) => yScale(d.value))
    .attr('width', xScale.bandwidth())
    .attr('height', (d: GraphDataPoint) => Math.max(0, IH - yScale(d.value)))
    .attr('fill', LINE_COLOR)
    .attr('rx', 2);

  if (xScale.bandwidth() >= 28) {
    g.selectAll('.v-lbl')
      .data(data)
      .enter()
      .append('text')
      .attr('x', (d: GraphDataPoint) => (xScale(d.label) ?? 0) + xScale.bandwidth() / 2)
      .attr('y', (d: GraphDataPoint) => yScale(d.value) - 4)
      .attr('text-anchor', 'middle')
      .attr('font-size', '10px')
      .attr('fill', '#333')
      .text((d: GraphDataPoint) => fmtVal(d.value));
  }

  addXAxisLabels(g, data, d => (xScale(d.label) ?? 0) + xScale.bandwidth() / 2);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderScatter(g: any, data: GraphDataPoint[], xLabel?: string, yLabel?: string) {
  const xVals = data.map(d => d.x ?? 0);
  const yVals = data.map(d => d.value);
  const xMin = Math.min(...xVals), xMax = Math.max(...xVals);
  const yMin = Math.min(...yVals), yMax = Math.max(...yVals);
  const xPad = (xMax - xMin) * 0.12 || 10;
  const yPad = (yMax - yMin) * 0.12 || 10;

  const xScaleS = d3.scaleLinear().domain([xMin - xPad, xMax + xPad]).range([0, IW]).nice();
  const yScaleS = d3.scaleLinear().domain([yMin - yPad, yMax + yPad]).range([IH, 0]).nice();

  xScaleS.ticks(5).forEach((tick: number) => {
    g.append('line').attr('x1', xScaleS(tick)).attr('x2', xScaleS(tick)).attr('y1', 0).attr('y2', IH).attr('stroke', '#e8eaed').attr('stroke-width', 1);
    g.append('text').attr('x', xScaleS(tick)).attr('y', IH + 16).attr('text-anchor', 'middle').attr('font-size', '10px').attr('fill', '#666').text(fmtVal(tick));
  });

  yScaleS.ticks(5).forEach((tick: number) => {
    g.append('line').attr('x1', 0).attr('x2', IW).attr('y1', yScaleS(tick)).attr('y2', yScaleS(tick)).attr('stroke', '#e8eaed').attr('stroke-width', 1);
    g.append('text').attr('x', -8).attr('y', yScaleS(tick) + 4).attr('text-anchor', 'end').attr('font-size', '10px').attr('fill', '#666').text(fmtVal(tick));
  });

  g.append('line').attr('x1', 0).attr('x2', IW).attr('y1', IH).attr('y2', IH).attr('stroke', '#ccc').attr('stroke-width', 1);
  g.append('line').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', IH).attr('stroke', '#ccc').attr('stroke-width', 1);

  // X-axis label
  if (xLabel) {
    g.append('text')
      .attr('x', IW / 2)
      .attr('y', IH + 48)
      .attr('text-anchor', 'middle')
      .attr('font-size', '11px')
      .attr('fill', '#555')
      .text(xLabel);
  }

  // Y-axis label (rotated)
  if (yLabel) {
    g.append('text')
      .attr('transform', `rotate(-90)`)
      .attr('x', -(IH / 2))
      .attr('y', -40)
      .attr('text-anchor', 'middle')
      .attr('font-size', '11px')
      .attr('fill', '#555')
      .text(yLabel);
  }

  g.selectAll('.sdot')
    .data(data)
    .enter()
    .append('circle')
    .attr('cx', (d: GraphDataPoint) => xScaleS(d.x ?? 0))
    .attr('cy', (d: GraphDataPoint) => yScaleS(d.value))
    .attr('r', 7)
    .attr('fill', LINE_COLOR)
    .attr('fill-opacity', 0.7)
    .attr('stroke', '#fff')
    .attr('stroke-width', 1.5);

  // Only label individual points when the dataset is small enough to read clearly.
  if (data.length <= 15) {
    g.selectAll('.slbl')
      .data(data)
      .enter()
      .append('text')
      .attr('x', (d: GraphDataPoint) => xScaleS(d.x ?? 0) + 9)
      .attr('y', (d: GraphDataPoint) => yScaleS(d.value) + 4)
      .attr('font-size', '9px')
      .attr('fill', '#555')
      .text((d: GraphDataPoint) => d.label);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderPie(svg: any, data: GraphDataPoint[]) {
  const cx = W / 2;
  const cy = H / 2 + 14;
  const radius = Math.min(IW, IH) / 2 - 4;
  const total = data.reduce((s, d) => s + d.value, 0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pie = (d3 as any).pie().value((d: any) => d.value).sort(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const arc = (d3 as any).arc().innerRadius(0).outerRadius(radius);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const labelArc = (d3 as any).arc().innerRadius(radius * 0.65).outerRadius(radius * 0.65);

  const g = svg.append('g').attr('transform', `translate(${cx},${cy})`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const arcs = g.selectAll('.slice').data(pie(data)).enter().append('g').attr('class', 'slice');

  arcs
    .append('path')
    .attr('d', arc)
    .attr('fill', (_: GraphDataPoint, i: number) => PIE_COLORS[i % PIE_COLORS.length])
    .attr('stroke', '#fff')
    .attr('stroke-width', 1.5);

  arcs
    .append('text')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .attr('transform', (d: any) => `translate(${labelArc.centroid(d)})`)
    .attr('text-anchor', 'middle')
    .attr('font-size', '9px')
    .attr('fill', '#222')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .text((d: any) => {
      const pct = Math.round((d.data.value / total) * 100);
      return pct >= 5 ? `${d.data.label} ${pct}%` : '';
    });
}
