// src/components/Latex.js
import React, { useEffect, useRef } from 'react';
import 'katex/dist/katex.min.css';
import renderMathInElement from 'katex/dist/contrib/auto-render';
import { groupMathDigits } from '../../utils/digitGrouping';

const Latex = ({ children }) => {
  const containerRef = useRef(null);

  useEffect(() => {
    if (containerRef.current) {
      renderMathInElement(containerRef.current, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
          { left: "\\[", right: "\\]", display: true }
        ],
        throwOnError: false,
        errorColor: '#cc0000',
      });
    }
  }, [children]);

  return <span ref={containerRef}>{typeof children === 'string' ? groupMathDigits(children) : children}</span>;
};

export default Latex;