// The gallery: a machine, its task, the signals it gives and the ones it takes. It is whole as a list of names, tasks and signals; it shows
// the pictures of the scenes (static/img/plant/scenes, those of the pages of the scenes too) once they exist.
import Link from '@docusaurus/Link';
import { useState } from 'react';
import { useTexts } from '../../texts';
import { Capture, useCaptures } from './captures';
import { SCENES } from './links';
import { MACHINES } from './machineList';
import styles from './Machines.module.css';

function Signals({ label, names, kind }) {
  return (
    <div className={styles[kind]}>
      <h4>
        {label} <span>{names.length}</span>
      </h4>
      <ul>
        {names.map((name) => (
          <li key={name}>
            <code>{name}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Machines() {
  const { machines } = useTexts();
  const { find } = useCaptures();
  // <id>.webp and <id>-dark.webp, and with -small at the end the ones for the choice
  const scene = (id, size = '') => find((_language, look) => `plant/scenes/${id}${look === 'dark' ? '-dark' : ''}${size}.webp`);
  const [chosen, setChosen] = useState(MACHINES[0].id);
  const { sensors, commands } = MACHINES.find(({ id }) => id === chosen);
  const picture = scene(chosen);
  return (
    <section className={styles.section} aria-labelledby="machines">
      <div className={styles.head}>
        <h2 id="machines">{machines.title}</h2>
        <p>{machines.lead}</p>
      </div>
      <fieldset className={styles.picker}>
        <legend className="zplc-spoken">{machines.choose}</legend>
        {MACHINES.map(({ id }) => {
          const small = scene(id, '-small');
          return (
            <label key={id} className={styles.option}>
              <input type="radio" name="machine" value={id} checked={id === chosen} onChange={() => setChosen(id)} />
              {small && <Capture sources={small} alt="" width={320} height={180} className={styles.small} />}
              <span>{machines.names[id]}</span>
            </label>
          );
        })}
      </fieldset>
      <div className={picture ? styles.machine : styles.machineAlone}>
        {picture && (
          <div className={styles.stage}>
            <Capture
              key={chosen}
              sources={picture}
              alt={`${machines.alt} ${machines.names[chosen]}.`}
              width={1280}
              height={720}
              className={styles.scene}
            />
          </div>
        )}
        <div className={styles.order}>
          <h3>{machines.names[chosen]}</h3>
          <p aria-live="polite">{machines.tasks[chosen]}</p>
          <Signals kind="tells" label={machines.tells} names={sensors} />
          <Signals kind="takes" label={machines.takes} names={commands} />
          <p className={styles.links}>
            <Link to={`${SCENES}/${chosen}`}>{machines.page}</Link>
            <Link to={SCENES}>{machines.all}</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
