// src/components/Stepper.jsx
import React from 'react';

export default function Stepper({ steps = [], current = 0 }) {
    return (
        <ol className="stepper">
            {steps.map((s, i) => {
                const state = i < current ? 'done' : i === current ? 'active' : 'todo';
                return (
                    <li key={i} className={`stepper-item ${state}`}>
                        <span className="stepper-dot">{i + 1}</span>
                        <span className="stepper-label">{s}</span>
                        {i < steps.length - 1 && <span className="stepper-line" aria-hidden="true" />}
                    </li>
                );
            })}
        </ol>
    );
}
