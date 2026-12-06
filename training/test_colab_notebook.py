import json
import unittest
from pathlib import Path

NOTEBOOK = Path(__file__).with_name("ULUGBEK_AI_COLAB_NEURAL_TRAINING.ipynb")


class ColabNotebookTests(unittest.TestCase):
    def test_notebook_is_valid_and_has_gpu_and_rights_gates(self):
        notebook = json.loads(NOTEBOOK.read_text(encoding="utf-8"))
        self.assertEqual(notebook.get("nbformat"), 4)
        cells = notebook.get("cells", [])
        self.assertGreaterEqual(len(cells), 8)
        source = "\n".join(
            "".join(cell.get("source", []))
            for cell in cells if cell.get("cell_type") == "code"
        )
        self.assertIn("torch.cuda.is_available()", source)
        self.assertIn("RIGHTS_CLEARED", source)
        self.assertIn("prepare_corpus.py", source)
        self.assertIn("continue_pretrain_lora.py", source)
        self.assertIn("Qwen/Qwen2.5-0.5B", source)
        self.assertIn("--resume-from-checkpoint", source)
        self.assertIn("adapter_model.safetensors", source)


if __name__ == "__main__":
    unittest.main()
