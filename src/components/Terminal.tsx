import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import 'xterm/css/xterm.css';
import { Terminal as TerminalIcon } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Terminal() {
    const terminalRef = useRef<HTMLDivElement>(null);
    const xtermRef = useRef<XTerm | null>(null);
    const [cursorPos, setCursorPos] = useState({ x: 0, y: 0, width: 0, height: 0, dx: 0, dy: 0 });
    const [isTyping, setIsTyping] = useState(false);

    useEffect(() => {
        if (!terminalRef.current) return;

        const term = new XTerm({
            cursorBlink: true,
            fontFamily: '"Monolisa Variable-Script", "MonoLisa Variable", MonoLisa, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
            fontSize: 15,
            letterSpacing: 0,
            lineHeight: 1.2,
            theme: {
                background: '#1a1b26',
                foreground: '#a9b1d6',
                cursor: 'transparent',
                selectionBackground: '#33467c',
                black: '#32344a',
                red: '#f7768e',
                green: '#9ece6a',
                yellow: '#e0af68',
                blue: '#7aa2f7',
                magenta: '#bb9af7',
                cyan: '#7dcfff',
                white: '#a9b1d6',
            },
            allowProposedApi: true,
            scrollback: 5000,
            smoothScrollDuration: 250,
            // Ensure no extra spacing
            disableStdin: false,
            cursorInactiveStyle: 'none', // Hide cursor when inactive
        });

        const fitAddon = new FitAddon();
        term.loadAddon(fitAddon);

        term.open(terminalRef.current);

        // Helper to update our custom cursor position
        const updateCursor = () => {
            const core = (term as any)._core;
            if (!core || !core._renderService) return;

            const dimensions = core._renderService.dimensions;
            const buffer = term.buffer.active;

            // xterm uses 0-indexed coords for buffer
            const x = buffer.cursorX * dimensions.actualCellWidth;
            const y = buffer.cursorY * dimensions.actualCellHeight;

            console.log(`Cursor Move: x=${x}, y=${y}`);

            setCursorPos(prev => {
                const prevX = prev.x - 8; // Remove padding to get actual cell x
                const prevY = prev.y - 8; // Remove padding to get actual cell y
                const dx = x - prevX;
                const dy = y - prevY;

                return {
                    x: x + 8, // +8 offset for terminal padding
                    y: y + 8, // +8 offset for terminal padding
                    width: dimensions.actualCellWidth,
                    height: dimensions.actualCellHeight,
                    dx: dx,
                    dy: dy
                };
            });
        };

        term.onCursorMove(updateCursor);
        term.onRender(updateCursor);

        term.onKey(() => {
            setIsTyping(true);
            setTimeout(() => setIsTyping(false), 50);
        });

        // Final measurement after open to avoid spacing issues
        setTimeout(() => {
            try {
                fitAddon.fit();
                updateCursor();
                invoke('resize_pty', {
                    size: { rows: term.rows, cols: term.cols }
                }).catch(err => console.error('Failed to resize PTY:', err));
            } catch (e) {
                console.error('Fit error:', e);
            }
        }, 500);

        xtermRef.current = term;

        let unlisten: UnlistenFn | null = null;

        const setupListen = async () => {
            if (!(window as any).__TAURI_INTERNALS__) return;
            try {
                unlisten = await listen<string>('terminal-data', (event) => {
                    term.write(event.payload);
                });
            } catch (err) {
                console.error('Failed to setup terminal-data listener:', err);
            }
        };

        setupListen();

        term.onData((data) => {
            invoke('write_to_pty', { data }).catch(err => console.error('Failed to write to PTY:', err));
        });

        term.onResize((size) => {
            invoke('resize_pty', {
                size: { rows: size.rows, cols: size.cols }
            }).catch(err => console.error('Failed to resize PTY on event:', err));
            updateCursor();
        });

        const handleResize = () => {
            try {
                fitAddon.fit();
                updateCursor();
            } catch (e) { }
        };

        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
            if (unlisten) unlisten();
            term.dispose();
            xtermRef.current = null;
        };
    }, []);

    return (
        <motion.div
            className="window-frame"
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.5, ease: "circOut" }}
        >
            <div className="window-header">
                <div className="window-controls">
                    <div className="control close"></div>
                    <div className="control minimize"></div>
                    <div className="control maximize"></div>
                </div>
                <div className="window-title">
                    <TerminalIcon size={14} style={{ marginRight: '6px' }} />
                    Tauri Terminal
                </div>
            </div>
            <div
                className="terminal-outer"
                style={{ position: 'relative', flexGrow: 1, overflow: 'hidden', backgroundColor: '#1a1b26' }}
            >
                {/* Neovide-style Animated Cursor with Stretch */}
                <motion.div
                    animate={{
                        x: cursorPos.x,
                        y: cursorPos.y,
                        width: cursorPos.width,
                        height: cursorPos.height,
                        skewX: cursorPos.dx * 0.1, // Lean into movement
                        scaleX: isTyping ? 1.2 : 1,
                    }}
                    transition={{
                        x: { type: "spring", stiffness: 600, damping: 25, mass: 0.5 },
                        y: { type: "spring", stiffness: 600, damping: 25, mass: 0.5 },
                        skewX: { type: "spring", stiffness: 300, damping: 20 },
                        scaleX: { duration: 0.1 }
                    }}
                    style={{
                        position: 'absolute',
                        backgroundColor: 'rgba(122, 162, 247, 0.6)',
                        border: '2px solid #7aa2f7',
                        zIndex: 100,
                        pointerEvents: 'none',
                        borderRadius: '2px',
                        boxShadow: '0 0 20px rgba(122, 162, 247, 0.8)',
                    }}
                />
                <div
                    ref={terminalRef}
                    className="terminal-container"
                    style={{ padding: '8px', height: '100%', position: 'relative', zIndex: 1 }}
                />
            </div>
        </motion.div>
    );
}
