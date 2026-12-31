import { BLANK } from "../../utils/blankValue";
import SymbolButton from "../common/SymbolButton";
import GrowingNumericInput from "../common/GrowingNumericInput";
import React, { useState, useEffect, useRef, useMemo } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMinus, faExchangeAlt, faCopy, faRightLeft } from "@fortawesome/free-solid-svg-icons";
import UnitPicker from "../common/UnitPicker";
import InlineMenuSelect from "../common/InlineMenuSelect";
import { useSessionUnits } from "../../context/SessionUnitsContext";
import { formatSignificant, withoutDigitGroups } from "../../utils/digitGrouping";
import { conversionQuantity, conversionUnitBase, convertMeasurementUnit, unitConverterCatalog } from "../../utils/unitConversion";
import './UnitConverter.css';

const UnitConverter = ({ isOpen, onClose }) => {
  const [position, setPosition] = useState({ x: 420, y: 150 });
  const [isMinimized, setIsMinimized] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const nodeRef = useRef(null);

  const { customUnits } = useSessionUnits();
  const customUnitSignature = customUnits.join('\0');
  const catalog = useMemo(() => isOpen ? unitConverterCatalog(customUnits) : [], [isOpen, customUnitSignature]); // eslint-disable-line react-hooks/exhaustive-deps
  const [category, setCategory] = useState('Voltage');
  const [fromUnit, setFromUnit] = useState('V');
  const [toUnit, setToUnit] = useState('mV');
  const [inputValue, setInputValue] = useState("");
  const [temperatureMode, setTemperatureMode] = useState('absolute');
  const [decibelMode, setDecibelMode] = useState('power');
  const activeGroup = catalog.find(group => group.label === category) || catalog[0];
  const activeUnits = activeGroup?.options || [];
  const changeCategory = value => {
    const units = catalog.find(group => group.label === value)?.options || [];
    setCategory(value);
    setFromUnit(units[0]?.value || 'Units');
    setToUnit(units[1]?.value || units[0]?.value || 'Units');
  };
  // Changing sessions cannot retain a unit that belonged only to the old session.
  useEffect(() => {
    if (!isOpen) return;
    const available = new Set(catalog.flatMap(group => group.options.map(option => option.value)));
    if (!available.has(fromUnit || 'Units') || !available.has(toUnit || 'Units')) changeCategory(activeGroup?.label || 'Voltage');
  }, [catalog, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const quantity = conversionQuantity(fromUnit);
  const temperature = ['Temperature', 'DewPoint'].includes(quantity);
  const decibel = [fromUnit, toUnit].some(unit => conversionUnitBase(unit) === 'dB');

  // Dragging Logic
  const handleMouseDown = (e) => {
    if (e.button !== 0 || e.target.closest('.conv-body, button, select, input')) return;
    setIsDragging(true);
    const rect = nodeRef.current.getBoundingClientRect();
    setDragOffset({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    });
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (isDragging) {
        setPosition({ x: e.clientX - dragOffset.x, y: e.clientY - dragOffset.y });
      }
    };
    const handleMouseUp = () => setIsDragging(false);

    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, dragOffset]);

  const conversion = useMemo(() => {
    if (!String(inputValue).trim()) return {value: BLANK};
    try { return {value: formatSignificant(convertMeasurementUnit(inputValue, fromUnit, toUnit, {temperatureMode, decibelMode}), 7)}; }
    catch (error) { return {value: BLANK, error: error.message}; }
  }, [inputValue, fromUnit, toUnit, temperatureMode, decibelMode]);
  const convertedValue = conversion.value;

  const handleSwap = () => {
      setFromUnit(toUnit);
      setToUnit(fromUnit);
  };

  const handleCopy = () => {
      if(convertedValue !== BLANK) {
          navigator.clipboard.writeText(withoutDigitGroups(convertedValue));
      }
  };

  if (!isOpen) return null;

  if (isMinimized) {
    return (
      <div 
        className="floating-tool-min"
        style={{ left: position.x, top: position.y }}
        onMouseDown={handleMouseDown}
        ref={nodeRef}
      >
        <FontAwesomeIcon icon={faRightLeft} />
        <span>Units</span>
        <div className="tool-controls">
          <button aria-label="Restore unit converter" onClick={() => setIsMinimized(false)}><FontAwesomeIcon icon={faExchangeAlt} /></button>
          <SymbolButton aria-label="Close unit converter" onClick={onClose} />
        </div>
      </div>
    );
  }

  return (
    <div 
      className="floating-tool converter-window"
      role="dialog" aria-label="Unit converter"
      style={{ left: position.x, top: position.y }}
      ref={nodeRef}
    >
      <div className="tool-header" onMouseDown={handleMouseDown}>
        <span>Unit Converter</span>
        <div className="tool-controls">
          <button aria-label="Minimize unit converter" onClick={() => setIsMinimized(true)}><FontAwesomeIcon icon={faMinus} /></button>
          <SymbolButton aria-label="Close unit converter" onClick={onClose} />
        </div>
      </div>

      <div className="conv-body">
        <label>Category</label>
        <InlineMenuSelect value={activeGroup?.label} options={catalog.map(group => ({value:group.label,label:group.label}))}
          onChange={changeCategory} ariaLabel="Conversion category" width="100%" menuWidth={280} showOptionMeta={false}/>
        {temperature && <InlineMenuSelect value={temperatureMode} onChange={setTemperatureMode} ariaLabel="Temperature conversion"
          options={[{value:'absolute',label:'Temperature'},{value:'difference',label:'Temperature difference'}]} width="100%" showOptionMeta={false}/>}
        {decibel && <InlineMenuSelect value={decibelMode} onChange={setDecibelMode} ariaLabel="Decibel ratio"
          options={[{value:'power',label:'Power ratio · 10 log₁₀'},{value:'amplitude',label:'Amplitude ratio · 20 log₁₀'}]} width="100%" showOptionMeta={false}/>}

        <div className="conv-grid">
            <div className="conv-side">
                <label>From</label>
                <GrowingNumericInput
                    type="number" 
                    aria-label="Value to convert"
                    value={inputValue} 
                    onChange={(e) => setInputValue(e.target.value)} 
                    placeholder="Value"
                />
                <UnitPicker value={fromUnit} onChange={setFromUnit} options={activeUnits} ariaLabel="From unit" width="100%"/>
            </div>

            <div className="conv-middle">
                <button className="icon-btn-round" onClick={handleSwap} title="Swap Units">
                    <FontAwesomeIcon icon={faExchangeAlt} />
                </button>
            </div>

            <div className="conv-side">
                <label>To</label>
                <div className="result-display">
                    <output aria-label="Converted value" aria-live="polite">{convertedValue}</output>
                    <button className="copy-btn-mini" onClick={handleCopy} title="Copy Result" disabled={convertedValue === BLANK}>
                        <FontAwesomeIcon icon={faCopy} />
                    </button>
                </div>
                <UnitPicker value={toUnit} onChange={setToUnit} options={activeUnits} ariaLabel="To unit" width="100%"/>
            </div>
        </div>
        {conversion.error && <p className="converter-error" role="alert">{conversion.error}</p>}
      </div>
    </div>
  );
};

export default UnitConverter;
