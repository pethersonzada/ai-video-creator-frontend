import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image
from streamlit.testing.v1 import AppTest

from film.art import artwork
from film.render import DEFAULT_BOARD, load_board


class StoryboardTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "board.json"
        self.board = load_board(DEFAULT_BOARD)

    def load(self):
        self.path.write_text(json.dumps(self.board), encoding="utf-8")
        return load_board(self.path)

    def test_all_pisa_artwork_is_portrait(self):
        for scene in self.board["scenes"]:
            self.assertEqual(artwork(scene, self.path.parent).size, (1080, 1920))

    def test_imported_image_stands_in_for_other_niches(self):
        image = self.path.with_name("astronomia.png")
        Image.new("RGB", (80, 120), "navy").save(image)
        self.board["scenes"] = [{
            "shot": "image", "image": image.name, "label": "ASTRONOMIA",
            "headline": "Um planeta distante", "captions": ["Existem mundos fora do Sistema Solar."],
        }]
        imported = self.load()
        self.assertEqual(artwork(imported["scenes"][0], image.parent).getpixel((0, 0)), (0, 0, 128))

    def test_invalid_scene_names_location(self):
        self.board["scenes"][1]["shot"] = {"name": "other"}
        with self.assertRaisesRegex(ValueError, "Cena 2: shot"):
            self.load()

    def test_rejects_images_outside_storyboard_directory(self):
        self.board["scenes"][0].update(shot="image", image=str(DEFAULT_BOARD.resolve()))
        with self.assertRaisesRegex(ValueError, "Cena 1: image"):
            self.load()

    def test_rejects_incorrect_motion_path_length(self):
        self.board["scenes"][0]["tilt"] = [0, 0]
        with self.assertRaisesRegex(ValueError, "tilt"):
            self.load()

    def test_studio_previews_default_board(self):
        app = AppTest.from_file(str(Path(__file__).with_name("studio.py"))).run()
        self.assertFalse(app.exception)
        app.button[0].click().run()
        self.assertFalse(app.exception)
        self.assertEqual(len(app.selectbox[0].options), 6)


if __name__ == "__main__":
    unittest.main()
