import Mermaid from '@theme-original/Mermaid';

// The theme leaves nothing in the page until its script has drawn the diagram, and then the text under it moves down. This box is there
// from the start; its height is in src/css/custom.css.
export default function MermaidWrapper(props) {
  return (
    <div className="zplc-diagram">
      <Mermaid {...props} />
    </div>
  );
}
