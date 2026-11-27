import { TableApp } from './TableApp';
import { back } from '../app/router';
import './table.css';
export default function TableScreen() { return <TableApp onExit={() => back('/cards')} />; }
