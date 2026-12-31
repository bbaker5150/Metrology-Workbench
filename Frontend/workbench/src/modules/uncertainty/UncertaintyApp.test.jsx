import { ConfirmRecordDeletesContext } from "./contexts/RecordDeletePolicy";
import { describe, test, expect, vi, beforeAll, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

// The analysis tree transitively imports the full Plotly bundle; stub it so the
// jsdom smoke test doesn't load it. (Charts only render once a point is
// selected, which this no-backend test never reaches.)
vi.mock("plotly.js-dist", () => ({ default: {} }));
const parseFile = vi.hoisted(() => vi.fn());
const savePdf = vi.hoisted(() => vi.fn());
vi.mock("./utils/fileIo", () => ({ parseSessionFile: parseFile, saveSessionToPdf: savePdf }));

const apiMock = vi.hoisted(() => {
  const state = {
    sessions: [],
    instruments: [],
    equations: [],
    bugReports: [],
  };
  const ok = (data) => Promise.resolve({ data });
  return {
    state,
    get: vi.fn((url) => {
      const path = String(url || "");
      if (path.includes("/sessions/") && !path.includes("/images/")) {
        return ok(state.sessions);
      }
      if (path.includes("/instruments/")) return ok(state.instruments);
      if (path.includes("/equations/")) return ok(state.equations);
      if (path.includes("/bug_reports/")) return ok(state.bugReports);
      return ok([]);
    }),
    post: vi.fn(() => ok({})),
    put: vi.fn(() => ok({})),
    patch: vi.fn(() => ok({})),
    delete: vi.fn(() => ok({})),
  };
});

// No Django backend in unit tests: make the session store resolve from the
// per-test fixture instead of hitting the network.
vi.mock("axios", () => {
  return {
    default: {
      get: apiMock.get,
      post: apiMock.post,
      put: apiMock.put,
      patch: apiMock.patch,
      delete: apiMock.delete,
    },
  };
});

import UncertaintyApp from "./UncertaintyApp";
import { generic5790, nominalY5020Resolution } from "./utils/testFixtures/generic5790";
import { ThemeProvider } from "../../shared/ThemeContext";
import { NotificationProvider } from "../../shared/NotificationContext";
import { readEditorDraft, saveEditorDraft } from "./utils/editorRecovery";
import { getTmdePointColumns } from "./utils/pointTmdeColumns";

beforeAll(async () => {
  // Resolve the real lazy Notes module before measuring user interaction.
  // Cold Vite transforms otherwise race findByRole's one-second DOM wait;
  // this keeps the production component and all Notes assertions intact.
  await import("./features/analysis/components/SessionNotesWorkspace");
  if (!window.matchMedia) {
    window.matchMedia = () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    });
  }
  if (!window.ResizeObserver) {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!window.PointerEvent) {
    window.PointerEvent = window.MouseEvent;
  }
});

beforeEach(() => {
  apiMock.state.sessions = [];
  apiMock.state.instruments = [];
  apiMock.state.equations = [];
  apiMock.state.bugReports = [];
  apiMock.get.mockClear();
  apiMock.post.mockClear();
  apiMock.put.mockClear();
  apiMock.patch.mockClear();
  apiMock.delete.mockClear();
  parseFile.mockReset();
  savePdf.mockReset().mockResolvedValue({ restorable: true });
  window.localStorage.clear();
});

describe("UncertaintyApp", () => {
  test.each([['pdf', 'application/pdf'], ['json', 'application/json']])('imports a session file (%s) silently and keeps import errors visible', async (extension, type) => {
    apiMock.state.sessions = [{ id: 1, name: 'Bench', uuts: [], tmdes: [], testPoints: [], uncReq: {} }];
    parseFile.mockResolvedValueOnce({ session: { id: 'imported-session', name: 'Imported budget', uuts: [], tmdes: [], testPoints: [], uncReq: {} }, images: new Map() });
    const { container } = render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
    await screen.findByRole('button', { name: 'Instrument Library' });
    expect(container.querySelector('#uncertainty-load-pdf')).toHaveAttribute('accept', '.json,.pdf');
    fireEvent.change(container.querySelector('#uncertainty-load-pdf'), { target: { files: [new File(['fixture'], `budget.${extension}`, { type })] } });
    await waitFor(() => expect(apiMock.put.mock.calls.some(([, data]) => data?.name === 'Imported budget')).toBe(true));
    await waitFor(() => expect(container.querySelector('#uncertainty-load-pdf').value).toBe(''));
    expect(screen.queryByText('Success')).not.toBeInTheDocument();
    expect(screen.queryByText(/imported as a new saved session/)).not.toBeInTheDocument();
    expect(container.querySelector('.notification-toast')).toBeNull();
    parseFile.mockRejectedValueOnce(new Error('The file does not contain a saved session.'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      fireEvent.change(container.querySelector('#uncertainty-load-pdf'), { target: { files: [new File(['bad'], `broken.${extension}`, { type })] } });
      expect(await screen.findByText('Load Failed')).toBeInTheDocument();
      expect(screen.getByText('The file does not contain a saved session.')).toBeInTheDocument();
    } finally { log.mockRestore(); }
  });

  test('loads saved note images before exporting the session PDF', async () => {
    const image = { id: 7, data: 'data:image/png;base64,AQID' };
    apiMock.state.sessions = [{ id: 1, name: 'Bench', uuts: [], tmdes: [], testPoints: [], uncReq: {}, noteImages: [{ id: 7, fileName: 'setup.png' }] }];
    const originalGet = apiMock.get.getMockImplementation();
    apiMock.get.mockImplementation((url, ...args) => String(url).includes('/sessions/1/images/')
      ? Promise.resolve({ data: [image] }) : originalGet(url, ...args));
    try {
      render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
      fireEvent.click(await screen.findByRole('button', { name: 'Export session' }));
      await waitFor(() => expect(savePdf).toHaveBeenCalledOnce());
      expect(savePdf.mock.calls[0][0].name).toBe('Bench');
      expect(savePdf.mock.calls[0][1].get(7)).toBe(image.data);
      expect(screen.queryByRole('menu')).toBeNull();
      expect(screen.queryByText(/^Report Saved Without|^Save Failed/)).toBeNull();
      image.id = 8;
      fireEvent.click(screen.getByRole('button', { name: 'Export session' }));
      expect(await screen.findByText('Report Saved Without Some Images')).toBeInTheDocument();
    } finally { apiMock.get.mockImplementation(originalGet); }
  });

  test("undoes and redoes Add and edits in the library without promoting a session draft", async () => {
    apiMock.state.sessions = [{id:1, name:'Bench', uuts:[], tmdes:[], testPoints:[], uncReq:{}}];
    render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
    fireEvent.click(await screen.findByRole('button',{name:'Instrument Library'}));
    const library = await screen.findByRole('dialog',{name:'Instrument library'});
    const shortcut = key => fireEvent.keyDown(window,{key,ctrlKey:true});
    const row = () => library.querySelector('tr[data-instrument-id]');
    fireEvent.click(within(library).getByRole('button',{name:'Add instrument'}));
    const id = row().dataset.instrumentId;
    shortcut('z'); expect(row()).toBeNull();
    shortcut('y'); expect(row().dataset.instrumentId).toBe(id);
    expect(apiMock.post).not.toHaveBeenCalled();
    fireEvent.mouseDown(row().querySelector('.inline-desc-combined'),{button:0});
    const make = within(row()).getByPlaceholderText('Mfr.');
    fireEvent.change(make,{target:{value:'Example'}});
    fireEvent.keyDown(make,{key:'Escape'});
    await waitFor(() => expect(row()).toHaveTextContent('Example'));
    expect(within(row()).getByRole('button', { name: 'Session only. Click to save to My library.' })).toHaveClass('inline-sync-badge--red');
    expect(apiMock.post).not.toHaveBeenCalled();
    shortcut('z');
    await waitFor(() => expect(row()).not.toHaveTextContent('Example'));
    expect(row().dataset.instrumentId).toBe(id);
    shortcut('z'); expect(row()).toBeNull();
    shortcut('y'); expect(row().dataset.instrumentId).toBe(id);
    shortcut('y'); await waitFor(() => expect(row()).toHaveTextContent('Example'));
    expect(library.querySelectorAll('tr[data-instrument-id]')).toHaveLength(1);
    expect(within(row()).getByRole('button', { name: 'Session only. Click to save to My library.' })).toHaveClass('inline-sync-badge--red');
    expect(apiMock.post).not.toHaveBeenCalled();
  });
  test("waits for an in-flight library edit before applying undo and redo", async () => {
    apiMock.state.sessions = [{id: 1, name: 'Bench', uuts: [], tmdes: [], testPoints: [], uncReq:{}}];
    const meter = {id: 'local-meter', scope: 'local', description: 'Bench meter', model: 'Original', functions: []};
    apiMock.state.instruments = [meter];
    let finishSave;
    apiMock.post.mockImplementationOnce((_url, data) => new Promise(resolve => {
      finishSave = () => resolve({data});
    }));
    render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
    fireEvent.click(await screen.findByRole('button', {name:'Instrument Library'}));
    const library = await screen.findByRole('dialog', {name:'Instrument library'});
    await waitFor(() => expect(library.querySelector('.inline-desc-combined')).not.toBeNull());
    fireEvent.mouseDown(library.querySelector('.inline-desc-combined'), {button:0});
    const model = within(library).getByPlaceholderText('Model', {exact:true});
    fireEvent.change(model, {target:{value:'New model'}});
    act(() => model.focus());
    fireEvent.keyDown(model, {key:'Escape'});
    await waitFor(() => expect(finishSave).toBeTypeOf('function'));
    fireEvent.keyDown(window, {key:'z', ctrlKey:true});
    await act(async () => finishSave());
    await waitFor(() => expect(apiMock.post.mock.calls.at(-1)[1].model).toBe('Original'));
    expect(library.querySelector('.inline-desc-combined')).toHaveTextContent('Original');
    fireEvent.keyDown(window, {key:'y', ctrlKey:true});
    await waitFor(() => expect(library.querySelector('.inline-desc-combined')).toHaveTextContent('New model'));
  });
  test("imports AC-shunt measurements directly into the first point budget with simplified tables and a blank Doc ID", async () => {
    const ti = { id: 'import-ti', type: 'uut', scope: 'validated', manufacturer: 'Fluke', model: 'Y5020 · TI',
      functions: [{ id: 'current', name: 'Current', unit: 'A', ranges: [10, 20].map(value => ({ id: `range-${value}`, min: value, max: value, unit: 'A',
        qualifier: { value: 1000, unit: 'Hz', isSingleValue: true },
        tolerances: { reading: { high: 100, low: -100, unit: 'ppm', symmetric: true, distribution: 'not_set' } } })) }] };
    apiMock.state.instruments = [ti];
    apiMock.state.sessions = [{ id: 100, name: 'Existing budget', testPoints: [], uuts: [], tmdes: [], uncReq: {} }];
    const snapshot = { id: 49, name: 'Imported shunt run', generic5790Instrument: generic5790,
      instruments: { test_instrument_model: 'Y5020', test_instrument_serial: 'TI' },
      points: [10, 20].map(current => ({ current, frequency: 1000, readerResolution: nominalY5020Resolution(current),
        analytics: { pair_delta_uut_ppm: current, pair_type_a_uncertainty_ppm: 2, n_pairs_used: 5 } })) };
    const originalGet = apiMock.get.getMockImplementation();
    apiMock.get.mockImplementation((url, ...args) => {
      if (String(url).includes('/ac-shunt/sessions/49/')) return Promise.resolve({ data: snapshot });
      if (String(url).includes('/ac-shunt/sessions/')) return Promise.resolve({ data: { available: true, pages: 1, sessions: [{ id: 49, session_name: snapshot.name, test_instrument_model: 'Y5020', test_instrument_serial: 'TI' }] } });
      return originalGet(url, ...args);
    });
    try {
      render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
      await screen.findByRole('button', { name: 'Instrument Overview' });
      fireEvent.click(screen.getByRole('button', { name: 'Import AC/DC shunt session' }));
      fireEvent.click(await screen.findByRole('button', { name: /Imported shunt run/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Create budget' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Uncertainty Budget' })).toHaveClass('active'));
      await waitFor(() => expect(document.querySelectorAll('.point-grid-item')).toHaveLength(2));
      const rows = [...document.querySelectorAll('.point-grid-item')];
      expect(rows[0]).toHaveClass('active-point');
      expect(document.querySelectorAll('.instrument-simplified-row')).toHaveLength(2);
      expect(document.querySelectorAll('[data-range-id]')).toHaveLength(0);
      const saved = apiMock.put.mock.calls.map(([, body]) => body).find(body => body?.name?.includes('Imported shunt run'));
      expect(saved.document).toBe('');
      expect(screen.getByText('Doc ID').closest('.session-header-field').querySelector('.session-header-value')).toHaveTextContent('–');
      expect(saved.simplifiedInstrumentTables).toBe(true);
      fireEvent.click(rows[1]);
      await waitFor(() => expect(document.querySelectorAll('.point-grid-item')[1]).toHaveClass('active-point'));
      expect(document.querySelectorAll('[data-range-id]')).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Uncertainty Budget' })).toHaveClass('active');
      fireEvent.click(screen.getByRole('button',{name:'Instrument Library'}));
      const instrumentLibrary=await screen.findByRole('dialog',{name:'Instrument library'});
      const libraryCell = instrumentLibrary.querySelector('.inline-desc-combined');
      fireEvent.mouseDown(libraryCell, { button: 0 });
      expect(instrumentLibrary.querySelector('.inline-desc-fields')).not.toBeNull();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      await waitFor(() => expect(instrumentLibrary.querySelector('.inline-desc-fields')).toBeNull());
      expect(screen.getByRole('button',{name:'Uncertainty Budget'})).toHaveClass('active');
      expect(document.querySelectorAll('.point-grid-item')[1]).toHaveClass('active-point');
      fireEvent.click(within(instrumentLibrary).getByRole('button',{name:'Close instrument library'}));
      // Escape belongs to open specifications, not the app's point deselection.
      for (const table of document.querySelectorAll('[data-tour="uut-table"], [data-tour="tmde-table"]')) {
        if (table.closest('.instrument-library-window')) continue;
        fireEvent.click(table.querySelector('.instrument-library-specifications'));
      }
      const workspaceRanges = () => [...document.querySelectorAll('[data-range-id]')].filter(row => !row.closest('.instrument-library-window'));
      expect(workspaceRanges().length).toBeGreaterThan(0);
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(workspaceRanges()).toHaveLength(0);
      expect(document.querySelectorAll('.point-grid-item')[1]).toHaveClass('active-point');
      expect(screen.getByRole('button', { name: 'Uncertainty Budget' })).toHaveClass('active');
      fireEvent.click(screen.getByRole('button', { name: 'Instrument Overview' }));
      for (const kind of ['uut', 'tmde']) {
        fireEvent.click(screen.getByRole('button', { name: `${kind.toUpperCase()} table view` }));
        expect(screen.getByRole('checkbox', { name: 'Show simplified view' })).toBeChecked();
        fireEvent.pointerDown(document.body);
        fireEvent.click(document.querySelector(`[data-tour="${kind}-table"] .instrument-library-specifications`));
      }
      expect(document.querySelector('[data-overview-instrument-specifications-expanded="true"]')).not.toBeNull();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(document.querySelectorAll('.instrument-simplified-row')).toHaveLength(2);
      expect(workspaceRanges()).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Instrument Overview' })).toHaveClass('active');
      fireEvent.click(screen.getByRole('button', { name: 'Uncertainty Budget' }));
      expect(document.querySelectorAll('.point-grid-item')[1]).toHaveClass('active-point');
      expect(document.querySelectorAll('.instrument-simplified-row')).toHaveLength(2);
    } finally { apiMock.get.mockImplementation(originalGet); }
  }, 30000);

  test.each([
    ['first visit', null, ['voltage','current']],
    ['collapsed list', {isGlobalExpanded:false,expandedFunctions:[],expandedUuts:[]}, []],
    ['partially collapsed list', {expandedFunctions:['voltage']}, ['voltage']],
  ])('restores test point expansion for %s', async (_, preferences, visible) => {
    apiMock.state.sessions = [{id:701,name:'Point expansion',uuts:[],tmdes:[],uncReq:{},
      testPoints:['Voltage','Current'].map((name,index)=>({id:`exp-${name.toLowerCase()}`,testPointInfo:{parameter:{name,value:index+1,unit:index?'A':'V'}},components:[],tmdeTolerances:[],specifications:{}}))}];
    if (preferences) window.localStorage.setItem('uncertalytics.uiPreferences.v1:701',JSON.stringify(preferences));
    const app = <ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>;
    let rendered=render(app);
    await screen.findByRole('combobox',{name:'Analysis Session'});
    await waitFor(()=>{
      for(const name of ['voltage','current']) expect(Boolean(document.querySelector(`[data-point-id="exp-${name}"]`))).toBe(visible.includes(name));
      expect(document.querySelectorAll('.measurement-group-container')).toHaveLength(2);
    });
    if (!preferences) {
      fireEvent.click(screen.getByTitle('Collapse All'));
      await waitFor(()=>expect(JSON.parse(window.localStorage.getItem('uncertalytics.uiPreferences.v1:701')).expandedFunctions).toEqual([]));
      rendered.unmount();
      rendered=render(app);
      await screen.findByRole('combobox',{name:'Analysis Session'});
      await waitFor(()=>expect(document.querySelectorAll('.measurement-group-container')).toHaveLength(2));
      expect(document.querySelector('[data-point-id="exp-voltage"]')).toBeNull();
      expect(document.querySelector('[data-point-id="exp-current"]')).toBeNull();
      expect(screen.getByTitle('Expand All')).toBeInTheDocument();
    }
  });

  test("a failed load says so instead of starting the walkthrough for a new user", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const originalGet = apiMock.get.getMockImplementation();
    apiMock.get.mockImplementation(() => Promise.reject(new Error("offline")));
    render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
    expect(await screen.findByText("Your saved sessions could not be loaded.", { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.getByText("No sessions loaded")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Uncertalytics walkthrough" })).not.toBeInTheDocument();
    apiMock.get.mockImplementation(originalGet);
    console.error.mockRestore();
  });

  test("starts the guided walkthrough without rendering an empty session dropdown", async () => {
    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    expect(await screen.findByText("No sessions yet")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Analysis Session" })).not.toBeInTheDocument();
    expect(
      await screen.findByRole("dialog", { name: "Uncertalytics walkthrough" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Welcome to Uncertalytics!")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    // Follow the real pointer sequence so the walkthrough's document listener
    // is installed before clicking a dialog that appeared on an async render.
    await act(async () => {});
    userEvent.click(screen.getByTitle("Add New Session"));
    expect(await screen.findByRole("combobox", { name: "Analysis Session" })).toBeInTheDocument();
    // The step completes but waits for Continue, and the session is the tutorial's own.
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    expect(screen.getByRole("heading", { name: "1.1 Analysis Sessions" })).toBeInTheDocument();
    expect(screen.getAllByText("Tutorial Session").length).toBeGreaterThan(0);
  });

  test("opens the walkthrough again from the header help button", async () => {
    apiMock.state.sessions = [
      {
        id: 100,
        name: "Help Session",
        measurementAreas: [],
        uuts: [],
        tmdes: [],
        testPoints: [],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const helpButton = await screen.findByRole("button", { name: "Open walkthrough" });
    expect(screen.queryByRole("dialog", { name: "Uncertalytics walkthrough" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Notes',exact:true}));
    fireEvent.click(helpButton);
    expect(
      screen.getByRole("dialog", { name: "Uncertalytics walkthrough" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chapter Selection" }));
    fireEvent.click(screen.getByRole("button", { name: "3.5 Results" }));
    // Jumping ahead builds the example in a separate session.
    await waitFor(() => expect(screen.getByRole("button", { name: "Uncertainty Budget", exact: true })).toHaveClass("active"));
    expect(screen.getByRole("heading", { name: "3.5 Results" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    expect(screen.getAllByText("Tutorial Session").length).toBeGreaterThan(0);
  });

  test("starts the walkthrough when the final existing session is deleted", async () => {
    apiMock.state.sessions = [
      {
        id: 102,
        name: "Last Session",
        measurementAreas: [],
        uuts: [],
        tmdes: [],
        testPoints: [],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const deleteButton = await screen.findByTitle("Delete Session");
    expect(
      screen.queryByRole("dialog", { name: "Uncertalytics walkthrough" }),
    ).not.toBeInTheDocument();

    fireEvent.click(deleteButton);
    const confirmation = await screen.findByRole("alertdialog", {
      name: "Delete Session",
    });
    fireEvent.click(within(confirmation).getByRole("button", { name: /Delete/i }));

    expect(
      await screen.findByRole("dialog", { name: "Uncertalytics walkthrough" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Welcome to Uncertalytics!")).toBeInTheDocument();
  });

  test("adds points chronologically and assigns the UUT from the row", async () => {
    const voltageFunction = {
      id: "fn-voltage",
      name: "Voltage",
      unit: "V",
      ranges: [{ id: "range-v", min: 0, max: 10, unit: "V" }],
    };
    apiMock.state.sessions = [
      {
        id: 99,
        name: "Multi UUT Session",
        measurementAreas: [],
        functionGroups: [{ name: "Voltage", unit: "V", kind: "uut" }],
        uuts: [
          {
            id: "uut-one",
            description: "Primary DMM",
            instrument: { manufacturer: "Mock", model: "100", functions: [voltageFunction] },
          },
          {
            id: "uut-two",
            description: "Backup DMM",
            instrument: { manufacturer: "Mock", model: "200", functions: [voltageFunction] },
          },
        ],
        tmdes: [],
        testPoints: [],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const addPoint = await screen.findByRole("button", { name: "Add direct point" });
    expect(
      screen.queryByRole("combobox", { name: /UUT for new Voltage test point/i }),
    ).not.toBeInTheDocument();
    fireEvent.click(addPoint);
    const uutSelect = await screen.findByRole(
      "button",
      { name: "UUT" },
      { timeout: 15000 },
    );
    // Real pointer activation blurs/commits the new point's value before the
    // UUT menu opens. A click-only event skips that critical browser sequence.
    userEvent.click(uutSelect);
    const uutList = await screen.findByRole("listbox", { name: "UUT" });
    expect(within(uutList).getByRole("option", { name: /Mock 100 Primary DMM/i })).toBeInTheDocument();
    expect(within(uutList).getByRole("option", { name: /Mock 200 Backup DMM/i })).toBeInTheDocument();
    userEvent.click(within(uutList).getByRole("option", { name: /Mock 100 Primary DMM/i }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "UUT" })).toHaveTextContent(
        /Mock 100 Primary DMM/i,
      ),
    );
    expect(
      screen.queryByText("Ready for your first test point"),
    ).not.toBeInTheDocument();
  });

  // Three voltage points: a and b on one UUT, c on another.
  const renderPointList = async () => {
    const uut = (id, model) => ({ id, description: "DMM", instrument: { manufacturer: "Mock", model, functions: [
      { id: "fn-voltage", name: "Voltage", unit: "V", ranges: [{ id: `range-${id}`, min: 0, max: 10, unit: "V" }] }] } });
    const point = (id, value, uutId) => ({ id, measurementType: "direct", associatedUutIds: [uutId], activeUutId: uutId,
      testPointInfo: { parameter: { name: "Voltage", value, unit: "V" } }, components: [] });
    apiMock.state.sessions = [{ id: 98, name: "Selection Session", measurementAreas: [], tmdes: [], uncReq: {},
      functionGroups: [{ name: "Voltage", unit: "V", kind: "uut" }],
      uuts: [uut("uut-one", "100"), uut("uut-two", "200")],
      testPoints: [point("a", "1", "uut-one"), point("b", "2", "uut-one"), point("c", "3", "uut-two")] }];
    render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
    await waitFor(() => expect(document.querySelectorAll(".point-grid-item")).toHaveLength(3));
    const row = id => document.querySelector(`.point-grid-item[data-point-id="${id}"]`);
    const rows = selector => [...document.querySelectorAll(`.point-grid-item:is(${selector})`)].map(node => node.dataset.pointId);
    const looksSelected = () => rows(".active, .active-point, .table-highlight");
    const shownUut = () => document.querySelector("tr.active-point-uut-row")?.textContent;
    return { row, rows, looksSelected, shownUut };
  };

  test("only the test points that actions use look selected", async () => {
    const { row, rows, looksSelected, shownUut } = await renderPointList();

    fireEvent.click(row("a"));
    fireEvent.click(row("b"), { ctrlKey: true });
    fireEvent.click(row("c"), { ctrlKey: true });
    expect(looksSelected()).toEqual(["a", "b", "c"]);
    await waitFor(() => expect(shownUut()).toMatch(/200/));
    // The point shown moves on to one that is still selected, with its own UUT.
    fireEvent.click(row("c"), { ctrlKey: true });
    expect(looksSelected()).toEqual(["a", "b"]);
    expect(rows(".active-point")).toEqual(["b"]);
    await waitFor(() => expect(shownUut()).toMatch(/100/));
    // Deselecting another one leaves it alone.
    fireEvent.click(row("a"), { ctrlKey: true });
    expect(looksSelected()).toEqual(["b"]);

    // With none left the budget stays open, and Delete has nothing to delete.
    // On a value too, Ctrl+click chooses the row instead of opening the field.
    fireEvent.click(within(row("b")).getByRole("button", { name: "Edit test point value" }), { ctrlKey: true });
    expect(looksSelected()).toEqual([]);
    expect(screen.getByRole("button", { name: "Uncertainty Budget" })).toHaveClass("active");
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(document.querySelectorAll(".point-grid-item")).toHaveLength(3);

    fireEvent.click(row("a"), { ctrlKey: true });
    fireEvent.click(row("c"), { shiftKey: true });
    expect(looksSelected()).toEqual(["a", "b", "c"]);
    // The name of a and b is one merged cell, in the row of a.
    fireEvent.click(row("b"));
    fireEvent.click(within(row("a")).getByRole("button", { name: "UUT" }));
    fireEvent.click(within(await screen.findByRole("listbox", { name: "UUT" })).getByRole("option", { name: /Mock 200/ }));
    await waitFor(() => expect(within(row("b")).getByRole("button", { name: "UUT" })).toHaveTextContent(/Mock 200/));
    expect(within(row("a")).getByRole("button", { name: "UUT" })).toHaveTextContent(/Mock 100/);
    expect(looksSelected()).toEqual(["b"]);

    fireEvent.click(row("a"), { ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "Delete" });
    await waitFor(() => expect([...document.querySelectorAll(".point-grid-item")].map(node => node.dataset.pointId)).toEqual(["c"]));
  }, 30000);

  test("only what was just pasted or added is selected", async () => {
    const { row, looksSelected } = await renderPointList();
    const order = () => [...document.querySelectorAll(".point-grid-item")].map(node => node.dataset.pointId);
    const press = (key, target = document.body) => fireEvent.keyDown(target, { key, ctrlKey: key !== "Delete" });
    const added = () => order().filter(id => !["a", "b", "c"].includes(id));

    fireEvent.click(row("a"));
    press("c");
    press("v");
    await waitFor(() => expect(order()).toEqual(["a", ...added(), "b", "c"]));
    expect(added()).toHaveLength(1);
    expect(looksSelected()).toEqual(added());
    // Deleting right after a paste takes back the paste, not the original.
    press("Delete");
    await waitFor(() => expect(order()).toEqual(["a", "b", "c"]));

    fireEvent.click(row("a"));
    fireEvent.click(row("c"), { ctrlKey: true });
    press("c");
    press("v");
    await waitFor(() => expect(added()).toHaveLength(2));
    expect(looksSelected()).toEqual(added());
    press("Delete");
    await waitFor(() => expect(order()).toEqual(["a", "b", "c"]));

    // Pasting on the area's header selects the area no longer, and copy follows.
    const header = document.querySelector(".area-header-sticky");
    fireEvent.click(row("b"));
    press("c");
    fireEvent.click(header);
    expect(looksSelected()).toEqual(["a", "b", "c"]);
    press("v", header);
    await waitFor(() => expect(added()).toHaveLength(1));
    expect(looksSelected()).toEqual(added());
    expect(header).toHaveAttribute("data-area-selected", "false");
    expect(document.activeElement).not.toBe(header);

    fireEvent.click(row("a"));
    fireEvent.click(screen.getByRole("button", { name: "Add direct point" }));
    await waitFor(() => expect(added()).toHaveLength(2));
    expect(looksSelected()).toHaveLength(1);
    expect(looksSelected()).not.toContain("a");
  }, 30000);

  test.each([false, true])("opens the library only by request, with saved open state %s", async (savedOpen) => {
    if (savedOpen) saveEditorDraft("open-instrument-builder", { mode: "library", data: null });
    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Close walkthrough" }));
    const builderButton = await screen.findByRole("button", {
      name: "Instrument Library",
    });
    expect(screen.queryByRole("dialog", { name: "Instrument library" })).not.toBeInTheDocument();
    expect(readEditorDraft("open-instrument-builder")).toBeNull();
    fireEvent.click(builderButton);
    expect(screen.getByRole("dialog", { name: "Instrument library" })).toBeInTheDocument();
    expect(readEditorDraft("open-instrument-builder")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Close instrument library" }));
    expect(screen.queryByRole("dialog", { name: "Instrument library" })).not.toBeInTheDocument();
  });

  test("adds an optional UUT column to the current session", async () => {
    apiMock.state.sessions = [
      {
        id: 109,
        name: "Custom Columns",
        measurementAreas: [],
        functionGroups: [{ name: "Voltage", unit: "V", kind: "uut" }],
        uuts: [
          {
            id: "uut-custom-column",
            description: "Custom UUT",
            instrument: {
              functions: [{ name: "Voltage", unit: "V", ranges: [] }],
            },
          },
        ],
        tmdes: [],
        testPoints: [],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const insertButtons = await screen.findAllByRole("button", {
      name: "Add column between Description and Range",
    });
    fireEvent.click(insertButtons[0]);
    const columnNames = await screen.findAllByRole("textbox", {
      name: "Column name",
    });
    const columnName = columnNames[0];
    fireEvent.change(columnName, {
      target: { value: "ICP use code" },
    });
    fireEvent.keyDown(columnName, { key: "Enter" });
    expect(
      (await screen.findAllByRole("columnheader", { name: "ICP use code" }))[0],
    ).toBeInTheDocument();
  });

  test("mounts the ported Uncertalytics app under the workbench shell", async () => {
    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>
    );

    // The ac-shunt-style chrome brand subtitle renders immediately.
    expect(
      await screen.findByText(/Uncertainty & Risk/i)
    ).toBeInTheDocument();
    // With no backend sessions, the empty-state placeholder is shown.
    expect(screen.getByText(/No Session Available/i)).toBeInTheDocument();
  });

  test("uses concise labels for uncertainty columns in the filter menu", async () => {
    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    await screen.findByText(/No Session Available/i);
    fireEvent.click(await screen.findByRole("button", { name: "Close walkthrough" }));
    fireEvent.click(screen.getByTitle("Columns"));

    expect(screen.getByText("Comb. Uncertainty", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("Exp. Uncertainty", { exact: true })).toBeInTheDocument();
    const menu = screen.getByRole("dialog", { name: "Visible test point columns" });
    for (const category of ["Measurement", "Risk", "Mitigation (GB + Int)", "Mitigation (Int Only)"]) {
      expect(within(menu).getByText(category, { exact: true })).toBeInTheDocument();
    }
    expect(screen.getByText("REOP @ test pt TUR")).toBeInTheDocument();
    expect(screen.getByText("Targeted REOP w/ GB")).toBeInTheDocument();
    expect(screen.getByText("Targeted REOP w/o GB")).toBeInTheDocument();
    expect(within(menu).queryByText("Warnings", { exact: true })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: /Point Information/ })).not.toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('button', { name: 'Hide Value' }));
    const valueOption = within(menu).getByRole('button', { name: 'Add Value column' });
    expect(valueOption.closest('.filter-option-group')?.textContent).toContain('Measurement');
    fireEvent.click(valueOption);
    fireEvent.click(within(menu).getByRole('button', { name: 'Reset Columns' }));
    expect(within(menu).queryByRole("checkbox")).not.toBeInTheDocument();
    const displayed = () => [...menu.querySelectorAll('[data-column-key]')].map(row => row.dataset.columnKey);
    expect(displayed()).toEqual(['section', 'uut', 'value', 'lowLimit', 'measurementUncertainty', 'tur', 'pfa', 'pfr', 'gbMult', 'gbLow', 'gbPfa', 'gbPfr', 'gbCalInt', 'noGbCalInt', 'noGbMeasRel']);
    expect(menu.querySelector('.point-column-selected .filter-option-group-title')).toBeNull();
    fireEvent.click(within(menu).getByRole('button', { name: 'Add Comb. Uncertainty column' }));
    expect(displayed().at(-1)).toBe('standardUncertainty');
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(displayed()).not.toContain('standardUncertainty');
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(displayed().at(-1)).toBe('standardUncertainty');
    fireEvent.click(within(menu).getByRole('button', { name: 'Hide UUT' }));
    fireEvent.click(within(menu).getByRole('button', { name: 'Add UUT column' }));
    expect(displayed().at(-1)).toBe('uut');
    expect(within(menu).queryByRole('button', { name: 'Add TMDE Limits column' })).toBeNull();
    fireEvent.click(within(menu).getByRole('button', { name: 'Add TAR column' }));
    expect(displayed().at(-1)).toBe('tar');
    expect(within(menu).getByRole('button', { name: 'Close column settings' }).parentElement).toBe(within(menu).getByRole('button', { name: 'Reset Columns' }).parentElement);

    fireEvent.click(within(menu).getByRole("button", { name: "Hide PFA" }));
    expect(within(menu).getByRole("button", { name: "Add PFA column" })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole("button", { name: "Reset Columns" }));
    expect(within(menu).getByRole("button", { name: "Hide PFA" })).toBeInTheDocument();
    expect(within(menu).queryByRole("button", { name: "Add PFA column" })).not.toBeInTheDocument();
    expect(
      screen.queryByText("Standard Uncertainty (combined)"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Measurement Uncertainty (expanded)"),
    ).not.toBeInTheDocument();
  });

  test("offers session risk defaults alongside optional point override columns", async () => {
    apiMock.state.sessions = [
      {
        id: 101,
        name: "Workbook Input Parity",
        analyst: "",
        organization: "NPSL",
        document: "",
        documentDate: "2026-07-20",
        measurementAreas: [],
        uuts: [],
        tmdes: [],
        testPoints: [],
        uncReq: {
          uncertaintyConfidence: 95,
          measRelCalcAssumed: 85,
          neededTUR: 4,
          reqPFA: 2,
          reliability: 85,
          calInt: 12,
        },
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const overviewTab = await screen.findByRole("button", {
      name: "Instrument Overview",
    });
    expect(overviewTab).toBeInTheDocument();
    const tabs = within(overviewTab.closest(".analysis-tabs")).getAllByRole("button");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Instrument Overview",
      "Uncertainty Budget",
      "Notes",
    ]);
    expect(
      within(document.querySelector(".results-sidebar")).queryByRole("button", {
        name: "Instrument Overview",
      }),
    ).not.toBeInTheDocument();
    const sessionInfoToggle = screen.getByRole("button", { name: /Session Info/i });
    expect(sessionInfoToggle).toHaveAttribute("aria-expanded", "true");
    const requirementsToggle = screen.getByRole("button", { name: "Risk & Mitigation Inputs" });
    expect(requirementsToggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(sessionInfoToggle);
    expect(sessionInfoToggle).toHaveAttribute("aria-expanded", "false");
    expect(requirementsToggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Confidence Level")).toBeInTheDocument();
    expect(screen.getAllByText("85%", { selector: ".session-header-value" }).length).toBeGreaterThan(0);
    fireEvent.click(sessionInfoToggle);
    expect(screen.getByText("Document Date")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Columns", exact: true }));
    for (const label of ["Confidence Level", "Assumed REOP", "TUR Needed", "PFA Required", "REOP Required", "Cal Int for assumed REOP"]) {
      expect(screen.getByRole("button", { name: `Add ${label} column`, exact: true })).toBeInTheDocument();
    }

  });

  test("tabs directly through the editable Session Info fields", async () => {
    apiMock.state.sessions = [
      {
        id: 102,
        name: "Keyboard Session",
        analyst: "",
        organization: "",
        document: "",
        documentDate: "",
        measurementAreas: [],
        uuts: [],
        tmdes: [],
        testPoints: [],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const nameDisplay = await screen.findByTitle("Edit Session Name");
    fireEvent.focus(nameDisplay);
    const nameInput = screen.getByRole("textbox", { name: "Session Name" });
    expect(nameInput).toHaveFocus();

    fireEvent.change(nameInput, { target: { value: "Updated Session" } });
    fireEvent.keyDown(nameInput, { key: "Tab" });
    const organizationInput = screen.getByRole("textbox", { name: "Organization" });
    expect(organizationInput).toHaveFocus();

    fireEvent.keyDown(organizationInput, { key: "Tab" });
    const analystInput = screen.getByRole("textbox", { name: "Analyst" });
    expect(analystInput).toHaveFocus();

    fireEvent.keyDown(analystInput, { key: "Tab" });
    const documentInput = screen.getByRole("textbox", { name: "Doc ID" });
    expect(documentInput).toHaveFocus();

    fireEvent.keyDown(documentInput, { key: "Tab" });
    const dateInput = screen.getByLabelText("Document Date");
    expect(dateInput).toHaveFocus();

    fireEvent.keyDown(dateInput, { key: "Tab" });
    const confidenceInput = screen.getByRole("textbox", { name: "Confidence Level" });
    expect(confidenceInput).toHaveFocus();
    fireEvent.keyDown(confidenceInput, { key: "Tab", shiftKey: true });
    fireEvent.keyDown(screen.getByLabelText("Document Date"), { key: "Tab", shiftKey: true });
    expect(screen.getByRole("textbox", { name: "Doc ID" })).toHaveFocus();
  });

  test("keeps measurement-point actions visible without a redundant accordion", async () => {
    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    await screen.findByText(/No Session Available/i);
    expect(screen.getByTitle("Expand All")).toBeInTheDocument();
    expect(screen.getByTitle("Columns")).toBeInTheDocument();

    expect(screen.getByTitle("Expand All")).toBeInTheDocument();
    expect(screen.getByTitle("Columns")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Test Points/ }),
    ).not.toBeInTheDocument();
  });

  test("replaces floating notes, images, and help with the session Notes tab", async () => {
    apiMock.state.sessions = [
      {
        id: 102,
        name: "Notes Session",
        notes: "Legacy note",
        noteImages: [],
        measurementAreas: [],
        uuts: [],
        tmdes: [],
        testPoints: [],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const notesTab = await screen.findByRole("button", { name: "Notes" });
    expect(screen.queryByLabelText("Session images")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Help and tutorial")).not.toBeInTheDocument();
    fireEvent.click(notesTab);
    expect(await screen.findByRole("region", { name: "Session notes" })).toBeInTheDocument();
    expect(screen.getByText("Legacy note")).toBeInTheDocument();
  });

  test("selects the first point for Uncertainty Budget and preserves every tab scroll position", async () => {
    apiMock.state.sessions = [
      {
        id: 103,
        name: "Tab State Session",
        measurementAreas: [],
        uuts: [
          {
            id: "uut-tabs",
            description: "Tab UUT",
            instrument: {
              functions: [
                {
                  id: "fn-tabs",
                  name: "Voltage",
                  unit: "V",
                  ranges: [{ id: "range-tabs", min: 0, max: 10, unit: "V" }],
                },
              ],
            },
          },
        ],
        tmdes: [],
        testPoints: [
          {
            id: "point-tabs",
            associatedUutIds: ["uut-tabs"],
            measurementType: "direct",
            testPointInfo: {
              parameter: { name: "Voltage", value: "5", unit: "V" },
            },
            uutTolerance: {
              functionName: "Voltage",
              rangeId: "range-tabs",
              min: 0,
              max: 10,
              unit: "V",
            },
            tmdeTolerances: [],
            components: [],
          },
        ],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const overviewTab = await screen.findByRole("button", {
      name: "Instrument Overview",
    });
    const notesTab = screen.getByRole("button", { name: "Notes" });
    const budgetTab = screen.getByRole("button", { name: "Uncertainty Budget" });
    document.querySelector(".analysis-content").scrollTop = 111;

    fireEvent.click(notesTab);
    await screen.findByRole("region", { name: "Session notes" });
    document.querySelector(".analysis-content").scrollTop = 222;

    fireEvent.click(budgetTab);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Uncertainty Budget" }),
      ).toHaveClass("active");
      expect(
        document.querySelector(".detailed-view-section-layout"),
      ).toBeInTheDocument();
    });
    document.querySelector(".analysis-content").scrollTop = 333;

    fireEvent.click(screen.getByRole("button", { name: "Instrument Overview" }));
    await waitFor(() => {
      expect(document.querySelector(".analysis-content").scrollTop).toBe(111);
    });
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    await waitFor(() => {
      expect(document.querySelector(".analysis-content").scrollTop).toBe(222);
    });
    fireEvent.click(screen.getByRole("button", { name: "Uncertainty Budget" }));
    await waitFor(() => {
      expect(document.querySelector(".analysis-content").scrollTop).toBe(333);
    });
  }, 30000);

  test.each([
    ["Voltage", true, false],
    ["Pressure", false, false],
    ["Voltage", true, true],
  ])("deleting %s returns to overview: %s (last area: %s)", async (deletedArea, returnsToOverview, lastArea) => {
    const areas = lastArea ? ["Voltage"] : ["Voltage", "Pressure"];
    apiMock.state.sessions = [{
      id: 104, name: "Delete area navigation", measurementAreas: [],
      measurementAreaGroups: areas.map(name => ({ name })),
      uuts: areas.map(name => ({
        id: `uut-${name}`, description: `${name} instrument`, measurementAreaNames: [name],
        instrument: { functions: [{ id: `fn-${name}`, name, unit: "V", ranges: [{ id: `range-${name}`, min: 0, max: 10, unit: "V" }] }] },
      })),
      tmdes: [],
      testPoints: areas.map(name => ({
        id: `point-${name}`, associatedUutIds: [`uut-${name}`], measurementType: "direct",
        testPointInfo: { measurementArea: name, parameter: { name, value: "5", unit: "V" } },
        uutTolerance: { functionName: name, min: 0, max: 10, unit: "V" },
        tmdeTolerances: [], components: [],
      })),
      uncReq: {},
    }];
    render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
    await screen.findByRole("button", { name: "Instrument Overview" });
    fireEvent.click(screen.getByRole("button", { name: "Uncertainty Budget" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Uncertainty Budget" })).toHaveClass("active"));
    fireEvent.click(screen.getByRole("button", { name: `Delete ${deletedArea} measurement area` }));
    expect(screen.queryByRole("alertdialog", { name: `Delete ${deletedArea}` })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: `Delete ${deletedArea} measurement area` })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: returnsToOverview ? "Instrument Overview" : "Uncertainty Budget" })).toHaveClass("active");
    });
    expect(screen.queryByText("No test point selected.")).not.toBeInTheDocument();
    expect(screen.queryByText("No Session Available")).not.toBeInTheDocument();
    if (lastArea) {
      fireEvent.click(screen.getByRole("button", { name: "Uncertainty Budget" }));
      expect(screen.getByRole("button", { name: "Instrument Overview" })).toHaveClass("active");
    }
  });

  test("renders named function headers in the sidebar", async () => {
    apiMock.state.sessions = [
      {
        id: 1,
        name: "Function Sidebar Session",
        analyst: "",
        organization: "NPSL",
        document: "",
        documentDate: "2026-06-25",
        measurementAreas: [
          { id: "area-1", name: "Electrical", color: "#3498db" },
        ],
        uuts: [
          {
            id: "uut-1",
            description: "Fluke DMM",
            measurementAreaId: "area-1",
            instrument: {
              id: "inst-1",
              manufacturer: "Fluke",
              model: "87V",
              functions: [
                {
                  id: "fn-r",
                  name: "Voltage",
                  unit: "V",
                  ranges: [
                    {
                      id: "range-r",
                      min: "0",
                      max: "100",
                      tolerances: { reading: { high: "1", low: "-1", unit: "%" } },
                    },
                  ],
                },
              ],
            },
          },
        ],
        tmdes: [],
        testPoints: [
          {
            id: "tp-1",
            section: "1.1",
            measurementAreaId: "area-1",
            associatedUutIds: ["uut-1"],
            testPointInfo: {
              parameter: { name: "Voltage", value: "10", unit: "V" },
            },
            uutTolerance: {
              functionId: "fn-r",
              functionName: "Voltage",
              rangeId: "range-r",
              min: "0",
              max: "100",
              unit: "V",
            },
            tmdeTolerances: [],
            specifications: {},
            components: [],
          },
        ],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>
    );

    // The sidebar is organized Function -> UUT -> Point. The point's own
    // parameter ("Voltage") is the top-level function node, replacing the old
    // measurement-area row.
    const functionRows = await screen.findAllByText("Voltage");
    expect(
      functionRows.some((row) => row.classList.contains("area-label")),
    ).toBe(true);
  });

  test("keeps mixed instrument functions and differently named points inside their authored Measurement Area", async () => {
    apiMock.state.sessions = [{
      id: 905, name: "Custom measurement areas", uncReq: {}, measurementAreas: [],
      measurementAreaGroups: [{ name: "Torque", kind: "uut", color: "#abcdef" },
        { name: "Torque", kind: "tmde", color: "#abcdef" }],
      uuts: [{ id: "length-uut", measurementAreaNames: ["Torque"], description: "Rule",
        instrument: { functions: [{ name: "Length", ranges: [{ id: "lr", unit: "m", min: 0, max: 10 }] }] } }],
      tmdes: [{ id: "weight-tmde", measurementAreaNames: ["Torque"], name: "Mass",
        instrument: { functions: [{ name: "Weight", ranges: [{ id: "wr", unit: "kg", min: 0, max: 5 }] }] } }],
      testPoints: [{ id: "moment-point", associatedUutIds: ["length-uut"],
        testPointInfo: { measurementArea: "Torque", parameter: { name: "Moment", unit: "N·m", value: "5" } },
        measurementType: "derived", tmdeTolerances: [], components: [], specifications: {} }],
    }];
    render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
    await screen.findByRole("button", { name: "Torque measurement area settings" });
    const sidebar = document.querySelector(".measurement-group-container");
    expect(sidebar.querySelector(".area-label").textContent).toBe("Torque");
    expect(sidebar.style.getPropertyValue("--sidebar-function-color")).toBe("#abcdef");
    expect(sidebar.querySelector(".function-header-unit-chip").textContent).toBe("N·m");
    expect([...document.querySelectorAll(".area-label")].map(node => node.textContent)).toEqual(["Torque"]);
    const area = screen.getAllByLabelText("Measurement area subsection name")[0];
    area.textContent = "Lever calibration";
    fireEvent.blur(area);
    await screen.findByRole("button", { name: "Lever calibration measurement area settings" });
    expect([...document.querySelectorAll(".area-label")].map(node => node.textContent)).toEqual(["Lever calibration"]);
    await waitFor(() => {
      const saved = apiMock.put.mock.calls.map(call => call[1]).find(data => data.id === 905);
      expect(saved.testPoints[0].testPointInfo).toEqual({ measurementArea: "Lever calibration", parameter: { name: "Moment", unit: "N·m", value: "5" } });
      expect(saved.uuts[0].instrument.functions[0].name).toBe("Length");
      expect(saved.tmdes[0].instrument.functions[0].name).toBe("Weight");
    });
  });

  test("keeps instrument tables full-width with left-aligned function controls", async () => {
    apiMock.state.sessions = [
      {
        id: 106,
        name: "Instrument Layout Session",
        measurementAreas: [],
        uuts: [
          {
            id: "uut-layout",
            description: "Layout UUT",
            instrument: {
              functions: [
                {
                  id: "fn-layout-uut",
                  name: "Voltage",
                  unit: "V",
                  ranges: [{ id: "range-layout-uut", min: 0, max: 10, unit: "V" }],
                },
              ],
            },
          },
        ],
        tmdes: [
          {
            id: "tmde-layout",
            description: "Layout TMDE",
            instrument: {
              functions: [
                {
                  id: "fn-layout-tmde",
                  name: "Voltage",
                  unit: "V",
                  ranges: [{ id: "range-layout-tmde", min: 0, max: 10, unit: "V" }],
                },
              ],
            },
          },
        ],
        testPoints: [],
        uncReq: {},
      },
    ];

    render(
      <ConfirmRecordDeletesContext.Provider value={true}><ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider></ConfirmRecordDeletesContext.Provider>,
    );

    const uutName = await screen.findByText("Layout UUT");
    const uutTable = uutName.closest("table");
    const uutRow = uutName.closest("tr");
    expect(uutRow).toHaveClass("instrument-function-row");
    expect(
      uutRow.style.getPropertyValue("--instrument-function-color"),
    ).not.toBe("");
    // Description 50 + Range 80 + Tolerance 60 + Resolution 60 + Status 64.
    expect(uutTable).toHaveStyle({ width: "100%", minWidth: "314px" });
    expect(uutTable.querySelector('th[data-instrument-column="sync"]')).toHaveTextContent('Status');
    expect(within(uutTable).getByRole('button', { name: 'Resize Status column', exact: true })).toBeInTheDocument();
    const widths = Array.from(uutTable.querySelectorAll("col")).map((column) =>
      Number.parseFloat(column.style.width),
    );
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(100, 5);
    expect(widths.at(-1)).toBeLessThan(widths[0]);

    const descriptionResizeHandle = within(uutTable).getByRole("button", {
      name: "Resize Description column",
    });
    fireEvent.keyDown(descriptionResizeHandle, { key: "ArrowRight" });
    const resizedWidths = Array.from(uutTable.querySelectorAll("col")).map(
      (column) => Number.parseFloat(column.style.width),
    );
    // With no jsdom geometry, the defaults supply 1224px, including the 96px
    // Status column. Keyboard resizing adds 12px only to Description.
    const defaultTableWidth = 1224;
    const percentToPixels = defaultTableWidth / 100;
    expect(resizedWidths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(defaultTableWidth + 12, 5);
    expect(resizedWidths[0]).toBeCloseTo(widths[0] * percentToPixels + 12, 5);
    expect(resizedWidths[1]).toBeCloseTo(widths[1] * percentToPixels, 5);
    const resizedTableWidth = Number.parseFloat(uutTable.style.minWidth);
    expect(resizedTableWidth).toBeGreaterThan(1000);
    expect(resizedWidths[1]).toBeCloseTo(widths[1] * percentToPixels, 5);
    expect(resizedWidths.at(-1)).toBeCloseTo(widths.at(-1) * percentToPixels, 5);
    expect(resizedWidths.at(-1)).toBe(96);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(uutTable.querySelector("col").style.width).toContain("%");
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(parseFloat(uutTable.querySelector("col").style.width)).toBeCloseTo(resizedWidths[0], 5);
    // A reset in the other instrument view must also leave pixel sizing mode.
    fireEvent(window, new CustomEvent("uncert-size-instrument-column", {
      detail: { kind: "uut", source: "other-view", widths: {} },
    }));
    expect(uutTable.querySelector("col").style.width).toContain("%");

    const cardHeader = uutTable
      .closest(".panel-card")
      .querySelector(".instrument-panel-card-header");
    expect(within(cardHeader).getByText("Unit Under Test")).toBeInTheDocument();

    const voltageFunction = Array.from(
      uutTable.querySelectorAll(".function-header-identity"),
    ).find((header) => header.textContent.includes("Voltage"));
    expect(voltageFunction).toBeInTheDocument();
    expect(
      voltageFunction
        .closest("tr")
        .style.getPropertyValue("--instrument-function-color"),
    ).toBe(uutRow.style.getPropertyValue("--instrument-function-color"));
    const functionActions = voltageFunction.parentElement.querySelector(
      ".function-header-actions",
    );
    expect(
      functionActions,
    ).toContainElement(
      within(voltageFunction.parentElement).getByRole("button", {
        name: "Add UUT to this measurement area",
      }),
    );
    expect(
      within(functionActions).getByRole("button", { name: "Delete Measurement Area" }),
    ).toHaveClass("range-header-action-btn--delete");

    fireEvent.mouseDown(uutRow.querySelector(".cell-description"));
    expect(uutRow).toHaveClass("instrument-selected");
    expect(
      within(uutTable.closest('.instrument-table-viewport').querySelector('.instrument-action-layer')).getByRole("button", {
        name: "Delete Instrument", hidden: true,
      }),
    ).toHaveClass("instrument-row-delete");
    expect(uutTable.querySelector('.instrument-row-delete')).toBeNull();
    expect(
      within(cardHeader).queryByRole("button", {
        name: "Delete Instrument",
      }),
    ).not.toBeInTheDocument();

    const addInstrumentButton = within(functionActions).getByRole("button", {
      name: "Add UUT to this measurement area",
    });
    expect(addInstrumentButton).toBeInTheDocument();

    fireEvent.contextMenu(screen.getByText("Layout UUT").closest("tr"), {
      clientX: 120,
      clientY: 160,
    });
    expect(await screen.findByText("Copy Instrument")).toBeInTheDocument();
    const instrumentMenu = document.querySelector(".context-menu");
    expect(within(instrumentMenu).getByText("Cut Instrument")).toBeInTheDocument();
    expect(
      within(instrumentMenu).getByText("Delete Instrument"),
    ).toBeInTheDocument();
    fireEvent.click(within(instrumentMenu).getByText("Delete Instrument"));
    const deleteDialog = screen.getByRole("alertdialog", { name: "Delete Instrument" });
    expect(deleteDialog).toHaveTextContent('Layout UUT');
    expect(deleteDialog).not.toHaveTextContent('instrument(s)');
    fireEvent.click(within(deleteDialog).getByRole("button", { name: "Close" }));

    const heightHandle = within(uutTable.closest(".panel-card")).getByRole(
      "button",
      { name: "Resize UUT table height" },
    );
    const tableContainer = uutTable.closest(".instrument-panel-table-container");
    uutTable.getBoundingClientRect = () => ({
      top: 0,
      right: 1200,
      bottom: 390,
      left: 0,
      width: 1200,
      height: 390,
      x: 0,
      y: 0,
      toJSON: () => {},
    });
    fireEvent.pointerDown(heightHandle, { clientY: 100 });
    fireEvent.pointerMove(document, { clientY: 200 });
    fireEvent.pointerUp(document);
    await waitFor(() => {
      expect(tableContainer.style.height).toBe("");
      expect(tableContainer.style.flex).toBe("0 0 auto");
      expect(
        window.localStorage.getItem(
          "uncertalytics:overview:uut:instrument-table-height:v2",
        ),
      ).toBeNull();
    });

    fireEvent.pointerDown(heightHandle, { clientY: 150 });
    fireEvent.pointerMove(document, { clientY: 70 });
    fireEvent.pointerUp(document);
    const heightKey = "uncertalytics:overview:uut:instrument-table-height:v2";
    const resizedHeight = localStorage.getItem(heightKey);
    expect(Number(resizedHeight)).toBeGreaterThan(0);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(localStorage.getItem(heightKey)).toBeNull();
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(localStorage.getItem(heightKey)).toBe(resizedHeight);

    const currentUutRow = screen.getByText("Layout UUT").closest("tr");
    // Open the editor through the real pointer sequence.
    userEvent.click(
      within(currentUutRow).getByRole("button", { name: "Set tolerance" }),
    );
    await waitFor(() => {
      expect(
        uutTable.querySelector(".inline-tolerance-editor--all"),
      ).toBeInTheDocument();
      expect(uutTable.querySelector("tr.inline-range-row")).toBeInTheDocument();
    });
    // Expanding the instrument does not select a range. The current UI exposes
    // +/x only after the user selects that specific range, not the instrument.
    userEvent.click(uutTable.querySelector("tr.inline-range-row .range-row-cell"));
    expect(uutTable.querySelector(".range-row-add")).toBeInTheDocument();
    expect(uutTable.querySelector(".range-row-delete")).toBeInTheDocument();
    fireEvent.pointerDown(descriptionResizeHandle, { clientX: 100 });
    fireEvent.pointerMove(document, { clientX: 120 });
    fireEvent.pointerUp(document);
    expect(
      uutTable.querySelector(".inline-tolerance-editor--all"),
    ).toBeInTheDocument();

    const rangeSummaryButton = within(uutTable).getByRole("button", {
      name: "0 to 10 V",
    });
    userEvent.click(rangeSummaryButton);
    await waitFor(() => {
      expect(within(uutTable).getByPlaceholderText("min")).toBeInTheDocument();
      expect(
        uutTable.querySelector(".inline-tolerance-editor--all"),
      ).not.toBeInTheDocument();
    });
    await new Promise((resolve) => window.setTimeout(resolve, 25));
    expect(within(uutTable).getByPlaceholderText("min")).toBeInTheDocument();

    const activeRangeRow = within(uutTable)
      .getByPlaceholderText("min")
      .closest("tr");
    const toleranceSummaryButton = within(activeRangeRow).getByRole("button", {
      name: "Set tolerance",
    });
    userEvent.click(toleranceSummaryButton);
    await waitFor(() => {
      expect(
        uutTable.querySelector(".inline-tolerance-editor--all"),
      ).toBeInTheDocument();
      expect(within(uutTable).queryByPlaceholderText("min")).not.toBeInTheDocument();
      expect(
        within(uutTable).getByTitle("Asymmetric tolerance"),
      ).toBeInTheDocument();
    });
    await new Promise((resolve) => window.setTimeout(resolve, 25));
    fireEvent.click(within(uutTable).getByTitle("Asymmetric tolerance"));
    expect(
      within(uutTable).getByTitle("Asymmetric tolerance"),
    ).toHaveAttribute("aria-pressed", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(
        uutTable.querySelector(".inline-tolerance-editor--all"),
      ).not.toBeInTheDocument();
    });
    const collapsedUutRow = screen.getByText("Layout UUT").closest("tr");
    userEvent.click(
      within(collapsedUutRow).getByRole("button", { name: "0 to 10 V" }),
    );
    await waitFor(() => {
      expect(uutTable.querySelector(".range-row-add")).toBeInTheDocument();
      expect(uutTable.querySelector(".range-row-delete")).toBeInTheDocument();
    });
  });

  test("keeps UUT functions visible when they have no test points", async () => {
    apiMock.state.sessions = [
      {
        id: 2,
        name: "Empty Function Session",
        analyst: "",
        organization: "NPSL",
        document: "",
        documentDate: "2026-06-25",
        measurementAreas: [],
        uuts: [
          {
            id: "uut-empty",
            description: "Pressure Standard",
            instrument: {
              manufacturer: "Fluke",
              model: "700G",
              functions: [
                {
                  id: "fn-pressure",
                  name: "Pressure",
                  unit: "psig",
                  ranges: [],
                },
              ],
            },
          },
          {
            id: "uut-with-point",
            description: "Reference Pressure UUT",
            instrument: {
              manufacturer: "Fluke",
              model: "2700G",
              functions: [
                {
                  id: "fn-pressure-2",
                  name: "Pressure",
                  unit: "psig",
                  ranges: [],
                },
              ],
            },
          },
          {
            id: "uut-empty-temperature",
            description: "Temperature Standard",
            instrument: {
              manufacturer: "Fluke",
              model: "1524",
              functions: [
                {
                  id: "fn-temperature",
                  name: "Temperature",
                  unit: "degC",
                  ranges: [],
                },
              ],
            },
          },
        ],
        tmdes: [],
        testPoints: [
          {
            id: "pressure-point",
            associatedUutIds: ["uut-with-point"],
            testPointInfo: {
              parameter: { name: "Pressure", value: "10", unit: "psig" },
            },
            tmdeTolerances: [],
            specifications: {},
            components: [],
          },
        ],
        uncReq: {},
      },
    ];
    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const functionRows = await screen.findAllByText("Pressure");
    expect(
      functionRows.some((row) => row.classList.contains("area-label")),
    ).toBe(true);
    const functionHeaders = functionRows
      .filter((row) => row.classList.contains("area-label"))
      .map((row) => row.closest(".area-header-sticky"));
    functionHeaders.forEach((header) => {
      const toggle = within(header).getByRole("button", {
        name: /^(Expand|Collapse) measurement area$/,
      });
      if (toggle.getAttribute("aria-expanded") === "false") {
        fireEvent.click(toggle);
      }
    });
    const uutSelect = await screen.findByRole("button", { name: "UUT" });
    fireEvent.click(uutSelect);
    const uutList = await screen.findByRole("listbox", { name: "UUT" });
    expect(
      within(uutList).getByRole("option", { name: /Fluke 700G Pressure Standard/i }),
    ).toBeInTheDocument();
    expect(document.querySelector(".uut-row")).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Add direct point" })[0],
    ).toBeInTheDocument();
    const emptyFunctionGroup = (await screen.findAllByText("Temperature"))
      .find((row) => row.classList.contains("area-label"))
      .closest(".measurement-group-container");
    expect(within(emptyFunctionGroup).queryByRole("button", {
      name: /^(Expand|Collapse) measurement area$/,
    })).not.toBeInTheDocument();
    expect(
      emptyFunctionGroup.querySelector(".sidebar-column-headers"),
    ).toBeNull();
    expect(emptyFunctionGroup.querySelector(".point-grid-item")).toBeNull();
    expect(screen.queryByText("No test points")).not.toBeInTheDocument();
  });

  test("applies persistent measurement area settings when adding subsequent points", async () => {
    apiMock.state.sessions = [
      {
        id: 104,
        name: "Function Template Session",
        functionGroups: [],
        measurementAreas: [],
        uuts: [
          {
            id: "uut-template",
            description: "Template UUT",
            instrument: {
              functions: [
                {
                  id: "fn-template",
                  name: "Torque",
                  unit: "lb-ft",
                  ranges: [
                    { id: "range-template", min: 0, max: 100, unit: "lb-ft" },
                  ],
                },
              ],
            },
          },
        ],
        tmdes: [],
        testPoints: [
          {
            id: "point-template",
            associatedUutIds: ["uut-template"],
            measurementType: "derived",
            equationString: "T=L*W",
            equationName: "Torque",
            variableMappings: { L: "Length", W: "Force" },
            variableNominals: {
              L: { value: 2, unit: "ft" },
              W: { value: 10, unit: "lb" },
            },
            inputCorrelations: { "L:W": 0.2 },
            components: [{ id: "operator", name: "Operator", value: 0.1 }],
            tmdeTolerances: [{ id: "tmde-copy", name: "Standard" }],
            budgetPropagationMethod: "montecarlo",
            monteCarloTrials: 25000,
            testPointInfo: {
              parameter: { name: "Torque", value: 20, unit: "lb-ft" },
            },
            uutTolerance: {
              functionName: "Torque",
              rangeId: "range-template",
              min: 0,
              max: 100,
              unit: "lb-ft",
            },
          },
        ],
        uncReq: {},
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const settingsButton = await screen.findByRole("button", {
      name: "Torque measurement area settings",
    });
    const functionName = screen
      .getAllByText("Torque")
      .find((node) => node.classList.contains("area-label"));
    expect(settingsButton.closest(".area-header-sticky").querySelector("[role=textbox]"))
      .toBe(functionName);
    fireEvent.click(settingsButton);
    expect(screen.getByText("Measurement Area Settings")).toBeInTheDocument();
    expect(screen.queryByText("Applied to this function")).not.toBeInTheDocument();
    expect(
      screen.getByText("New points carry over entire budget of initial point."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: /Reuse the first point's equation/i }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Derived" }));
    expect(
      screen.getByRole("checkbox", { name: /Reuse the first point's equation/i }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Reuse the first point's equation/i }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Reuse the first point's budget/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add derived point" }));

    await waitFor(() => {
      const savedSession = apiMock.put.mock.calls
        .map((call) => call[1])
        .find((session) => session?.id === 104 && session.testPoints?.length === 2);
      expect(savedSession).toBeTruthy();
      const created = savedSession.testPoints.find(
        (point) => point.id !== "point-template",
      );
      expect(created).toMatchObject({
        measurementType: "derived",
        equationString: "T=L*W",
        equationName: "Torque",
        variableMappings: { L: "Length", W: "Force" },
        inputCorrelations: { "L:W": 0.2 },
        components: [{ id: "operator", name: "Operator", value: 0.1 }],
        tmdeTolerances: [{ id: "tmde-copy", name: "Standard" }],
        budgetPropagationMethod: "montecarlo",
        monteCarloTrials: 25000,
      });
      expect(savedSession.measurementAreaGroups[0].pointCreationSettings).toEqual({
        mode: "derived",
        reuseEquation: true,
        reuseBudget: true,
      });
    });
  }, 15000);

  test("keeps Delete scoped to the selected library or workspace instrument", async () => {
    apiMock.state.sessions = [
      {
        id: 3,
        name: "Keyboard Ownership Session",
        analyst: "",
        organization: "NPSL",
        document: "",
        documentDate: "2026-07-16",
        measurementAreas: [],
        uuts: [
          {
            id: "uut-behind-modal",
            description: "Underlying Pressure UUT",
            instrument: {
              id: "uut-instrument",
              manufacturer: "Fluke",
              model: "700G",
              functions: [
                {
                  id: "pressure-function",
                  name: "Pressure",
                  unit: "psig",
                  ranges: [],
                },
              ],
            },
          },
        ],
        tmdes: [],
        testPoints: [],
        uncReq: {},
      },
    ];
    apiMock.state.instruments = [
      {
        id: "library-delete-target",
        manufacturer: "Acme",
        model: "LIB-DELETE",
        description: "Library Delete Target",
        scope: "local",
        functions: [
          {
            id: "voltage-function",
            name: "Voltage",
            unit: "V",
            ranges: [],
          },
        ],
      },
    ];

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const uutLabels = await screen.findAllByText(/Underlying Pressure UUT/);
    const uutRow = uutLabels
      .map((label) => label.closest("tr"))
      .find(Boolean);
    expect(uutRow).toBeTruthy();
    fireEvent.click(uutRow);
    expect(uutRow).toHaveClass("selected-row");

    fireEvent.click(
      screen.getByRole("button", { name: "Instrument Library" }),
    );
    const library = await screen.findByRole("dialog", { name: "Instrument library" });
    fireEvent.mouseDown(within(library).getByText(/Library Delete Target/).closest("td"), { button: 0 });
    fireEvent.keyDown(window, { key: "Delete" });

    await waitFor(() => expect(within(library).queryByText(/Library Delete Target/)).not.toBeInTheDocument());
    expect(apiMock.delete).toHaveBeenCalledWith(expect.stringContaining("/instruments/library-delete-target/"), expect.any(Object));
    expect(screen.queryByRole("alertdialog", { name: /Remove instruments|Delete Instrument/ })).not.toBeInTheDocument();
    expect(apiMock.state.sessions[0].uuts).toHaveLength(1);
    const remainingUut = screen.getAllByText(/Underlying Pressure UUT/).map(label => label.closest("tr")).find(Boolean);
    fireEvent.pointerDown(remainingUut, { button: 0 });
    fireEvent.mouseDown(remainingUut, { button: 0 });
    fireEvent.click(remainingUut);
    expect(remainingUut).toHaveClass("selected-row");
    expect(library.querySelector(".instrument-selected, .selected-row")).toBeNull();
    fireEvent.keyDown(window, { key: "Delete" });
    await waitFor(() => expect(screen.queryByText("Underlying Pressure UUT", { exact: true })).not.toBeInTheDocument());
    expect(screen.queryByRole("alertdialog", { name: /Remove instruments|Delete Instrument/ })).not.toBeInTheDocument();
  });

  test.each(["10", ""])("adds manual components with measurement value %s", async (measurementValue) => {
    apiMock.state.sessions = [
      {
        id: 4,
        name: "Inline Manual Budget Session",
        analyst: "",
        organization: "NPSL",
        document: "",
        documentDate: "2026-07-16",
        measurementAreas: [],
        uuts: [
          {
            id: "uut-inline-manual",
            description: "Voltage UUT",
            instrument: {
              id: "inst-inline-manual",
              functions: [
                {
                  id: "fn-voltage-inline",
                  name: "Voltage",
                  unit: "V",
                  ranges: [
                    {
                      id: "range-voltage-inline",
                      min: "0",
                      max: "100",
                      unit: "V",
                      tolerances: {
                        reading: { high: "1", low: "-1", unit: "%" },
                      },
                    },
                  ],
                },
              ],
            },
          },
        ],
        tmdes: [],
        testPoints: [
          {
            id: "tp-inline-manual",
            associatedUutIds: ["uut-inline-manual"],
            activeUutId: "uut-inline-manual",
            measurementType: "direct",
            testPointInfo: {
              parameter: { name: "Voltage", value: measurementValue, unit: "V" },
            },
            uutTolerance: {
              functionId: "fn-voltage-inline",
              functionName: "Voltage",
              rangeId: "range-voltage-inline",
              min: "0",
              max: "100",
              unit: "V",
              tolerances: {
                reading: { high: "1", low: "-1", unit: "%" },
              },
            },
            tmdeTolerances: [],
            specifications: {},
            components: [],
          },
        ],
        uncReq: {
          uncertaintyConfidence: 95,
          reliability: 85,
          guardBandMultiplier: 1,
        },
      },
    ];
    window.localStorage.setItem(
      "uncertalytics.uiPreferences.v1:4",
      JSON.stringify({
        expandedFunctions: ["voltage"],
        expandedUuts: ["voltage::uut-inline-manual"],
        sidebarColumns: {
          gbPfa: true,
          noGbPfa: true,
        },
      }),
    );

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(document.querySelectorAll(".point-grid-item")).toHaveLength(1);
    });
    const pointList = screen.getByRole("region", { name: "Test points" });
    for (const category of ["Measurement", "Risk", "Mitigation (GB + Int)", "Mitigation (Int Only)"]) {
      expect(within(pointList).queryByText(category, { exact: true })).not.toBeInTheDocument();
    }
    const headers = pointList.querySelector(".sidebar-column-headers");
    expect(within(headers).queryByText("Info", { exact: true })).not.toBeInTheDocument();
    for (const label of ["Value", "PFA", "PFR", "GB Mult", "PFA no GB"]) {
      expect(within(headers).getByText(label, { exact: true })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByTitle("Columns"));
    fireEvent.click(screen.getByRole("button", { name: "Hide Section" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Section column" }));
    expect(
      document.querySelector(".sidebar-column-header-cell--section"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sort by Section" }),
    ).not.toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    fireEvent.click(
      screen.getByRole("button", { name: "Voltage measurement area settings" }),
    );
    const derivedOption = screen.getByRole("radio", { name: "Derived" });
    expect(derivedOption).toHaveAttribute("aria-checked", "false");
    fireEvent.click(derivedOption);
    expect(derivedOption).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("button", { name: "Add derived point" }),
    ).toBeInTheDocument();
    // Function settings update existing points too; switch back so this test
    // can continue through the direct-point budget workflow below.
    fireEvent.click(screen.getByRole("radio", { name: "Direct" }));

    const pointRow = document.querySelector(".point-grid-item");
    const columnHeader = document.querySelector(".sidebar-column-headers");
    const pointFunctionGroup = pointRow.closest(".measurement-group-container");
    expect(
      pointFunctionGroup.style.getPropertyValue("--sidebar-function-color"),
    ).not.toBe("");
    expect(
      pointFunctionGroup.style.getPropertyValue("--function-input-accent"),
    ).toBe(
      pointFunctionGroup.style.getPropertyValue("--sidebar-function-color"),
    );
    expect(pointRow.style.gridTemplateColumns).toBe(
      columnHeader.style.gridTemplateColumns,
    );
    expect(pointRow.style.gridTemplateColumns).toMatch(/^\d+px(?: \d+px)*$/);
    // Display order can differ from JSX order; each cell keeps its semantic identity.
    expect(pointRow.querySelector('[data-sidebar-column="uut"] .point-uut-summary')).not.toBeNull();
    expect(pointRow.querySelector('[data-sidebar-column="value"] .point-value-number')).not.toBeNull();
    expect(pointRow.querySelector('[data-sidebar-column="section"]')).toHaveClass('point-section');
    // Full-width point lists distribute spare width across automatic columns.
    const divider = screen.getByRole("separator", { name: "Resize test point list" });
    fireEvent.doubleClick(divider);
    fireEvent.doubleClick(divider);
    expect(divider).toHaveAttribute("aria-valuetext", "Test points only");
    expect(pointRow.style.gridTemplateColumns).toBe(columnHeader.style.gridTemplateColumns);
    const tracks = [...pointRow.style.gridTemplateColumns.matchAll(/minmax\(([\d.]+)px, ([\d.]+)fr\)/g)];
    expect(tracks).toHaveLength(columnHeader.children.length);
    for (const [, minimum, weight] of tracks) {
      expect(Number(minimum)).toBeGreaterThan(0);
      expect(Number(weight)).toBe(Number(minimum));
    }
    fireEvent.keyDown(divider, { key: "Escape" });
    fireEvent.click(pointRow);
    expect(pointRow).toHaveClass("active-point");
    fireEvent.keyDown(pointRow, { key: "Escape" });
    await waitFor(() => expect(pointRow).not.toHaveClass("active-point"));
    expect(document.querySelectorAll(".point-grid-item.active")).toHaveLength(0);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Add component to budget" })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    fireEvent.click(pointRow);
    expect(
      await screen.findByRole("button", { name: "Uncertainty Budget" }),
    ).toBeInTheDocument();

    const addButton = await screen.findByRole("button", {
      name: "Add component to budget",
    });
    fireEvent.click(addButton);
    fireEvent.click(
      await screen.findByRole("button", { name: /Add manual component/i }),
    );

    expect(await screen.findByLabelText("Error source name")).toBeInTheDocument();
    const stillOpenAddManual = screen.getByRole("button", {
      name: /Add manual component/i,
    });
    expect(stillOpenAddManual).toBeInTheDocument();
    fireEvent.click(stillOpenAddManual);
    expect(await screen.findAllByLabelText("Error source name")).toHaveLength(2);
    expect(
      screen.queryByText("Manual Component", { selector: "h3" }),
    ).not.toBeInTheDocument();
  }, 30000);

  test("shows only the relevant UUT function in detail until Show All is selected", async () => {
    apiMock.state.sessions = [
      {
        id: 3,
        name: "Accordion Session",
        analyst: "",
        organization: "NPSL",
        document: "",
        documentDate: "2026-07-16",
        measurementAreas: [],
        uuts: [
          {
            id: "uut-accordion",
            description: "Voltage UUT",
            instrument: {
              id: "inst-accordion",
              functions: [
                {
                  id: "fn-voltage",
                  name: "Voltage",
                  unit: "V",
                  ranges: [
                    {
                      id: "range-voltage",
                      min: "0",
                      max: "100",
                      unit: "V",
                      tolerances: {
                        reading: { high: "1", low: "-1", unit: "%" },
                      },
                    },
                  ],
                },
                {
                  id: "fn-pressure",
                  name: "Pressure",
                  unit: "psi",
                  ranges: [
                    {
                      id: "range-pressure",
                      min: "0",
                      max: "100",
                      unit: "psi",
                    },
                  ],
                },
              ],
            },
          },
        ],
        tmdes: [],
        testPoints: [
          {
            id: "tp-accordion-1",
            associatedUutIds: ["uut-accordion"],
            activeUutId: "uut-accordion",
            testPointInfo: {
              parameter: { name: "Voltage", value: "10", unit: "V" },
            },
            uutTolerance: {
              functionId: "fn-voltage",
              functionName: "Voltage",
              rangeId: "range-voltage",
              min: "0",
              max: "100",
              unit: "V",
              tolerances: {
                reading: { high: "1", low: "-1", unit: "%" },
              },
            },
            tmdeTolerances: [],
            specifications: {},
            components: [],
          },
          {
            id: "tp-accordion-2",
            associatedUutIds: ["uut-accordion"],
            activeUutId: "uut-accordion",
            testPointInfo: {
              parameter: { name: "Voltage", value: "20", unit: "V" },
            },
            uutTolerance: {
              functionId: "fn-voltage",
              functionName: "Voltage",
              rangeId: "range-voltage",
              min: "0",
              max: "100",
              unit: "V",
              tolerances: {
                reading: { high: "1", low: "-1", unit: "%" },
              },
            },
            tmdeTolerances: [],
            specifications: {},
            components: [],
          },
        ],
        uncReq: {},
      },
    ];
    window.localStorage.setItem(
      "uncertalytics.uiPreferences.v1:3",
      JSON.stringify({
        expandedFunctions: ["voltage"],
        expandedUuts: ["voltage::uut-accordion"],
      }),
    );

    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>,
    );

    const collapseButtons = await screen.findAllByRole("button", {
      name: "Collapse measurement area instruments",
    });
    const voltageOverviewCollapse = collapseButtons.find((button) =>
      button.closest("tr")?.textContent.includes("Voltage"),
    );
    expect(voltageOverviewCollapse).toBeDefined();
    fireEvent.click(voltageOverviewCollapse);
    expect(
      screen.getByRole("button", { name: "Expand measurement area instruments" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(document.querySelectorAll(".point-grid-item")).toHaveLength(2);
    });
    fireEvent.click(document.querySelectorAll(".point-grid-item")[0]);
    const detailUutCard = await waitFor(() => {
      const card = document.querySelector(".uut-detail-card");
      expect(card).toBeInTheDocument();
      return card;
    });
    expect(within(detailUutCard).queryByText("Pressure")).not.toBeInTheDocument();
    fireEvent.click(
      within(detailUutCard).getByRole("button", { name: "UUT table view" }),
    );
    fireEvent.click(within(detailUutCard).getByRole("checkbox", { name: "Show all measurement areas" }));
    expect(await within(detailUutCard).findByText("Pressure")).toBeInTheDocument();

    const activeUutRow = document.querySelector("tr.active-point-uut-row");
    const activeUutTable = activeUutRow?.closest("table");
    const toleranceButton = activeUutRow?.querySelector(
      "td.cell-tolerance button.inline-tolerance-summary",
    );
    expect(toleranceButton).toBeInTheDocument();
    userEvent.click(toleranceButton);
    await waitFor(() => {
      expect(
        activeUutTable.querySelector(".inline-tolerance-editor--all"),
      ).toBeInTheDocument();
    });
    const rangeButton = activeUutTable.querySelector(
      "td[data-range-cell] button.inline-tolerance-summary",
    );
    expect(rangeButton).toBeInTheDocument();
    userEvent.click(rangeButton);
    await waitFor(() => {
      expect(
        activeUutTable.querySelector(
          "td[data-range-cell] .inline-range-editor.is-editing",
        ),
      ).toBeInTheDocument();
      expect(
        activeUutTable.querySelector(".inline-tolerance-editor--all"),
      ).not.toBeInTheDocument();
    });
    await new Promise((resolve) => window.setTimeout(resolve, 25));
    expect(
      activeUutTable.querySelector(
        "td[data-range-cell] .inline-range-editor.is-editing",
      ),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(document.querySelectorAll(".point-grid-item")).toHaveLength(2);
    });
    fireEvent.click(document.querySelectorAll(".point-grid-item")[1]);
    await waitFor(() => {
      expect(
        within(detailUutCard).queryByText("Pressure"),
      ).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Instrument Overview" }));
    const overviewCollapsed = await screen.findByRole("button", {
      name: "Expand measurement area instruments",
    });
    expect(overviewCollapsed.closest("tr")).toHaveTextContent("Voltage");
    expect(
      screen
        .getAllByRole("button", { name: "Collapse measurement area instruments" })
        .some((button) =>
          button.closest("tr")?.textContent.includes("Pressure"),
        ),
    ).toBe(true);
  }, 30000);

  test("zooms a table around the cursor without zooming the page when scale is unlocked", async () => {
    localStorage.setItem("workbench:ui-scale-lock", "false");
    localStorage.setItem("uncertalytics.uiSizing.v1", JSON.stringify({scopedZoomLevels:{}}));
    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>
    );
    await screen.findByText(/No Session Available/i);

    const card = document.createElement("div");
    card.className = "panel-card";
    const header = document.createElement("div");
    header.className = "panel-card-header";
    const surface = document.createElement("div");
    surface.className =
      "panel-table-container instrument-panel-table-container";
    surface.scrollLeft = 40;
    surface.scrollTop = 60;
    surface.getBoundingClientRect = () => ({
      left: 100,
      top: 200,
      right: 500,
      bottom: 500,
      width: 400,
      height: 300,
      x: 100,
      y: 200,
      toJSON: () => {},
    });

    const table = document.createElement("table");
    const cell = document.createElement("td");
    table.appendChild(cell);
    surface.appendChild(table);
    card.appendChild(header);
    card.appendChild(surface);
    document.body.appendChild(card);

    fireEvent.wheel(cell, {
      ctrlKey: true,
      deltaY: -100,
      clientX: 250,
      clientY: 300,
    });

    expect(surface.dataset.zoomLevel).toBe("1.1");
    expect(table.style.zoom).toBe("1.1");
    expect(header.style.zoom).toBe("1.1");
    expect(surface.scrollLeft).toBeCloseTo(59);
    expect(surface.scrollTop).toBeCloseTo(76);
    expect(document.documentElement.style.zoom || "").toBe("");

    const appHeaderSurface = document.querySelector(
      ".app-chrome-zoom-surface",
    );
    const appHeaderContent = appHeaderSurface.querySelector(
      ":scope > .scoped-zoom-content",
    );
    fireEvent.wheel(appHeaderContent, {
      ctrlKey: true,
      deltaY: -100,
      clientX: 200,
      clientY: 70,
    });
    expect(appHeaderSurface.dataset.zoomLevel).toBe("1.1");
    expect(appHeaderContent.style.zoom).toBe("1.1");

    const resultsSurface = document.createElement("div");
    resultsSurface.className = "budget-results-zoom-surface";
    resultsSurface.dataset.scopedZoomKey = "budget-results:test";
    const resultsContent = document.createElement("div");
    resultsContent.className = "scoped-zoom-content";
    resultsSurface.appendChild(resultsContent);
    document.body.appendChild(resultsSurface);
    fireEvent.wheel(resultsContent, {
      ctrlKey: true,
      deltaY: -100,
      clientX: 10,
      clientY: 10,
    });
    expect(resultsSurface.dataset.zoomLevel).toBe("1.1");
    expect(resultsContent.style.zoom).toBe("0.88");

    // A portal library owns its complete scale, even over its nested table.
    const library = document.createElement('div');
    library.className = 'instrument-library-window';
    library.dataset.scopedZoomKey = 'instrument-library';
    library.innerHTML = '<div class="scoped-zoom-content"><div class="panel-table-container"><table><tbody><tr><td>Library</td></tr></tbody></table></div></div>';
    document.body.appendChild(library);
    fireEvent.wheel(library.querySelector('td'), {ctrlKey:true,deltaY:-100,clientX:10,clientY:10});
    expect(library.dataset.zoomLevel).toBe('1.1');
    expect(library.firstChild.style.zoom).toBe('1.1');
    expect(library.querySelector('table').style.zoom || '').toBe('');
    expect(surface.dataset.zoomLevel).toBe('1.1');
    await waitFor(() => expect(JSON.parse(localStorage.getItem('uncertalytics.uiSizing.v1')).scopedZoomLevels['instrument-library']).toBe(1.1));
    library.remove();

    window.localStorage.setItem(
      "uncertalytics:uut:instrument-column-widths:v2",
      JSON.stringify({ description: 999 }),
    );
    fireEvent.keyDown(window, { key: "0", ctrlKey: true });
    expect(
      window.localStorage.getItem(
        "uncertalytics:uut:instrument-column-widths:v2",
      ),
    ).toBeNull();
    await waitFor(() => {
      expect(
        JSON.parse(
          window.localStorage.getItem("uncertalytics.uiSizing.v1") || "{}",
        ).scopedZoomLevels,
      ).toEqual({});
    });

    card.remove();
    resultsSurface.remove();
  });

  test("zooms the measurement equation area around the cursor when scale is unlocked", async () => {
    localStorage.setItem("workbench:ui-scale-lock", "false");
    render(
      <ThemeProvider>
        <NotificationProvider>
          <MemoryRouter>
            <UncertaintyApp />
          </MemoryRouter>
        </NotificationProvider>
      </ThemeProvider>
    );
    await screen.findByText(/No Session Available/i);

    const surface = document.createElement("div");
    surface.className = "measurement-equation-card measurement-equation-zoom-surface";
    surface.scrollLeft = 20;
    surface.scrollTop = 30;
    surface.getBoundingClientRect = () => ({
      left: 50,
      top: 100,
      right: 450,
      bottom: 300,
      width: 400,
      height: 200,
      x: 50,
      y: 100,
      toJSON: () => {},
    });

    const content = document.createElement("div");
    content.className = "scoped-zoom-content";
    const input = document.createElement("input");
    content.appendChild(input);
    surface.appendChild(content);
    document.body.appendChild(surface);

    fireEvent.wheel(input, {
      ctrlKey: true,
      deltaY: -100,
      clientX: 150,
      clientY: 160,
    });

    expect(surface.dataset.zoomLevel).toBe("1.1");
    expect(content.style.zoom).toBe("1.1");
    expect(surface.scrollLeft).toBeCloseTo(32);
    expect(surface.scrollTop).toBeCloseTo(39);

    surface.remove();
  });
});

test("requires confirmation for session deletion even when record deletes are immediate", async () => {
  apiMock.state.sessions = [{ id: 120, name: "SharePoint session", measurementAreas: [], uuts: [], tmdes: [], testPoints: [], uncReq: {} }];
  render(<ConfirmRecordDeletesContext.Provider value={false}><ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider></ConfirmRecordDeletesContext.Provider>);
  fireEvent.click(await screen.findByTitle("Delete Session"));
  const confirmation = await screen.findByRole("alertdialog", { name: "Delete Session" });
  expect(apiMock.delete).not.toHaveBeenCalled();
  fireEvent.click(within(confirmation).getByRole("button", { name: /Delete/i }));
  await waitFor(() => expect(apiMock.delete).toHaveBeenCalledWith(expect.stringContaining("/sessions/120/")));
  expect(screen.queryByRole("alertdialog", { name: "Delete Session" })).not.toBeInTheDocument();
});


test("uses personal column defaults for an unconfigured session and preserves session overrides", async () => {
  localStorage.setItem("uncertalytics.pointColumnDefaults.v1", JSON.stringify({ columns: { warningIcons: false, pfa: false, section: true }, order: ["value", "section"] }));
  localStorage.setItem("uncertalytics.uiPreferences.v1:905", JSON.stringify({ sidebarColumns: { pfa: true } }));
  apiMock.state.sessions = [{ id: 905, name: "Personal defaults", measurementAreas: [], uuts: [], tmdes: [], testPoints: [], uncReq: {} }];
  render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
  await screen.findByTitle("Delete Session");
  fireEvent.click(screen.getByTitle("Columns"));
  const menu = screen.getByRole("dialog", { name: "Visible test point columns" });
  expect(within(menu).queryByRole("button", { name: /Point Information/ })).not.toBeInTheDocument();
  expect(within(menu).getByRole("button", { name: "Hide Section" })).toBeInTheDocument();
  expect(within(menu).getByRole("button", { name: "Hide PFA" })).toBeInTheDocument();
  fireEvent.click(within(menu).getByRole("button", { name: "Reset Columns" }));
  expect(within(menu).getByRole("button", { name: "Add PFA column" })).toBeInTheDocument();
  expect(within(menu).getAllByLabelText(/^Move /).slice(0, 2).map(row => row.getAttribute("aria-label"))).toEqual(["Move Value", "Move Section"]);
});

test('offers named TMDE columns only for session instruments and restores their selection after reopening', async () => {
  const masters = ['Meter A','Meter B'].map((name,index) => ({id:`meter-${index}`,name,
    instrument:{functions:[{id:'voltage',name:'Voltage',unit:'V',ranges:[{id:'10V',min:0,max:10,unit:'V',resolution:.001,
      tolerances:{floor:{high:(index+1)*.01,low:-(index+1)*.01,unit:'V',distribution:'1.960'}}}]}]}}));
  const point = {id:'column-point',measurementType:'direct',testPointInfo:{parameter:{name:'Voltage',value:5,unit:'V'}},
    uutTolerance:{floor:{high:.1,low:-.1,unit:'V',distribution:'1.732'}},tmdeTolerances:[],
    components:masters.map(master=>({id:`c-${master.id}`,tmdeBudgetSourceId:master.id,tmdeBudgetRangeId:'10V'}))};
  apiMock.state.sessions = [{id:907,name:'Named standards',uuts:[],tmdes:masters,testPoints:[point],uncReq:{}},
    {id:908,name:'No standards',uuts:[],tmdes:[],testPoints:[],uncReq:{}}];
  const app = <ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>;
  let view = render(app);
  await screen.findByTitle('Delete Session');
  fireEvent.click(screen.getByTitle('Columns'));
  const menu = screen.getByRole('dialog',{name:'Visible test point columns'});
  expect(within(menu).queryByRole('button',{name:'Add TMDE Limits column'})).toBeNull();
  for (const name of ['Meter A Limits','Meter A Uncertainty','Meter B Limits','Meter B Uncertainty']) {
    fireEvent.click(within(menu).getByRole('button',{name:`Add ${name} column`}));
  }
  fireEvent.keyDown(within(menu).getByLabelText('Move Meter B Uncertainty'), {key:'ArrowUp'});
  fireEvent.pointerDown(document.body);
  const definitions = getTmdePointColumns(masters);
  const cell = key => document.querySelector(`[data-point-id="column-point"] [data-sidebar-column="${key}"]`);
  expect(cell(definitions[0].key)).toHaveTextContent('4.990 to 5.010 V');
  expect(cell(definitions[1].key)).toHaveTextContent('±0.01 V');
  expect(cell(definitions[2].key)).toHaveTextContent('4.980 to 5.020 V');
  expect(cell(definitions[3].key)).toHaveTextContent('±0.02 V');
  expect(cell(definitions[0].key)).not.toHaveTextContent('Meter A');
  expect(document.querySelector('.sidebar-column-headers')).toHaveTextContent('Meter A Limits');
  await waitFor(()=>expect(JSON.parse(localStorage.getItem('uncertalytics.uiPreferences.v1:907')).sidebarColumns[definitions[0].key]).toBe(true));
  fireEvent.change(screen.getByRole('combobox',{name:'Analysis Session'}),{target:{value:'908'}});
  await waitFor(()=>expect(screen.getByRole('combobox',{name:'Analysis Session'})).toHaveValue('908'));
  fireEvent.click(screen.getByTitle('Columns'));
  expect(screen.queryByRole('button',{name:/Meter [AB]/})).toBeNull();
  fireEvent.pointerDown(document.body);
  fireEvent.change(screen.getByRole('combobox',{name:'Analysis Session'}),{target:{value:'907'}});
  await waitFor(()=>expect(cell(definitions[0].key)).toHaveTextContent('4.990 to 5.010 V'));
  view.unmount();
  view = render(app);
  await waitFor(()=>expect(cell(definitions[2].key)).toHaveTextContent('4.980 to 5.020 V'));
  expect(document.querySelector('.sidebar-column-headers')).toHaveTextContent('Meter B Uncertainty');
  const headers = [...document.querySelectorAll('.sidebar-column-header-cell')].map(header => header.textContent);
  expect(headers.indexOf('Meter B Uncertainty')).toBeLessThan(headers.indexOf('Meter B Limits'));
}, 20000);


test("previews a workspace resize without laying out the point list until release", async () => {
  apiMock.state.sessions = [{ id: 950, name: "Resize workspace", testPoints: [], uuts: [], tmdes: [], uncReq: {} }];
  render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
  await screen.findByTitle("Delete Session");
  const divider = screen.getByRole("separator", { name: "Resize test point list" });
  const container = divider.parentElement;
  const sidebar = container.querySelector(".results-sidebar");
  const startWidth = parseFloat(sidebar.style.width);
  vi.spyOn(container, "getBoundingClientRect").mockReturnValue({ width: 1600 });
  vi.spyOn(sidebar, "getBoundingClientRect").mockReturnValue({ width: startWidth });
  Object.defineProperties(container, { offsetWidth: { value: 1600 }, clientWidth: { value: 1600 } });
  fireEvent.pointerDown(divider, { button: 0, clientX: 500, pointerId: 1 });
  expect(divider).toHaveClass("is-dragging");
  fireEvent.pointerMove(document, { clientX: 610, pointerId: 1 });
  await waitFor(() => expect(divider.style.transform).toBe("translateX(110px)"));
  expect(sidebar.style.width).toBe(`${startWidth}px`);
  fireEvent.pointerUp(document, { pointerId: 1 });
  expect(divider).not.toHaveClass("is-dragging");
  expect(divider.style.transform).toBe("");
  expect(sidebar.style.width).toBe(`${startWidth + 110}px`);
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  expect(sidebar.style.width).toBe(`${startWidth}px`);
  fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
  expect(sidebar.style.width).toBe(`${startWidth + 110}px`);
  const hiddenTableKey = "uncertalytics:budget-column-widths:v1:hidden-test-table";
  localStorage.setItem(hiddenTableKey, '{"limit":160}');
  fireEvent.keyDown(document.body, { key: "0", ctrlKey: true });
  expect(localStorage.getItem(hiddenTableKey)).toBeNull();
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  expect(localStorage.getItem(hiddenTableKey)).toBe('{"limit":160}');
  expect(sidebar.style.width).toBe(`${startWidth + 110}px`);
});

test("cycles through point fit, full points and instrument fit while collapsing details", async () => {
  apiMock.state.sessions = [{ id: 906, name: "Fit modes", measurementAreas: [], uuts: [], tmdes: [], testPoints: [], uncReq: {} }];
  render(<ThemeProvider><NotificationProvider><MemoryRouter><UncertaintyApp /></MemoryRouter></NotificationProvider></ThemeProvider>);
  await screen.findByTitle("Delete Session");
  const divider = screen.getByRole('separator', { name: 'Resize test point list' });
  fireEvent.doubleClick(divider);
  expect(divider).toHaveAttribute('aria-valuetext', 'Auto-fit test points');
  fireEvent.doubleClick(divider);
  expect(divider).toHaveAttribute('aria-valuetext', 'Test points only');
  expect(screen.getByRole('button', { name: /Session Info/i })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('button', { name: 'Risk & Mitigation Inputs' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.doubleClick(divider);
  expect(divider).toHaveAttribute('aria-valuetext', 'Auto-fit instrument tables');
  await waitFor(() => expect(JSON.parse(localStorage.getItem('uncertalytics.uiSizing.v1')).instrumentAutoFit).toBe(true));
  fireEvent.keyDown(divider, { key: 'Enter' });
  expect(divider).toHaveAttribute('aria-valuetext', 'Auto-fit test points');
  fireEvent.keyDown(divider, { key: 'Escape' });
  expect(divider).toHaveAttribute('aria-valuetext', 'Free-hand split view');
});
