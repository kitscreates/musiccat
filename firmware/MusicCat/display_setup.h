// =====================================================================
//  display_setup.h  -  tells the graphics library how the screen is wired
//  You don't need to change anything in this file.
//  (To pick your board type, use BOARD_TYPE in config.h.)
// =====================================================================
#pragma once

#if BOARD_TYPE == 0
  // Let the LovyanGFX library look at the screen chip and pick the right
  // settings by itself. It knows both versions of the ESP32-2432S028.
  #define LGFX_SUNTON_ESP32_2432S028
  #include <LovyanGFX.hpp>
  #include <LGFX_AUTODETECT.hpp>
  static LGFX tft;

#else
  #include <LovyanGFX.hpp>

  class CatScreen : public lgfx::LGFX_Device {
  #if BOARD_TYPE == 2
    lgfx::Panel_ST7789  panel;   // two-USB-port boards
  #else
    lgfx::Panel_ILI9341 panel;   // one-USB-port boards
  #endif
    lgfx::Bus_SPI        bus;
    lgfx::Light_PWM      light;
    lgfx::Touch_XPT2046  touch;

  public:
    CatScreen() {
      {
        auto cfg = bus.config();
        cfg.spi_host   = SPI2_HOST;
        cfg.spi_mode   = 0;
        cfg.freq_write = 40000000;
        cfg.freq_read  = 16000000;
        cfg.spi_3wire  = false;
        cfg.use_lock   = true;
        cfg.dma_channel = SPI_DMA_CH_AUTO;
        cfg.pin_sclk = 14;
        cfg.pin_mosi = 13;
        cfg.pin_miso = 12;
        cfg.pin_dc   = 2;
        bus.config(cfg);
        panel.setBus(&bus);
      }
      {
        auto cfg = panel.config();
        cfg.pin_cs   = 15;
        cfg.pin_rst  = -1;
        cfg.pin_busy = -1;
        cfg.panel_width  = 240;
        cfg.panel_height = 320;
  #if BOARD_TYPE != 2
        cfg.offset_rotation = 2;
  #endif
        cfg.readable   = true;
        cfg.bus_shared = false;
        panel.config(cfg);
      }
      {
        auto cfg = light.config();
        cfg.pin_bl      = 21;
        cfg.invert      = false;
        cfg.freq        = 12000;
        cfg.pwm_channel = 7;
        light.config(cfg);
        panel.setLight(&light);
      }
      {
        auto cfg = touch.config();
        cfg.x_min = 300;  cfg.x_max = 3900;
        cfg.y_min = 3700; cfg.y_max = 200;
        cfg.pin_int    = -1;
        cfg.bus_shared = false;
        cfg.spi_host   = -1;   // the touch chip has its own pins
        cfg.pin_sclk = 25;
        cfg.pin_mosi = 32;
        cfg.pin_miso = 39;
        cfg.pin_cs   = 33;
  #if BOARD_TYPE == 2
        cfg.offset_rotation = 2;
  #endif
        touch.config(cfg);
        panel.setTouch(&touch);
      }
      setPanel(&panel);
    }
  };
  static CatScreen tft;
#endif

// The cat is drawn here first, then copied to the screen in one go.
// That stops the picture from flickering.
static LGFX_Sprite canvas(&tft);
