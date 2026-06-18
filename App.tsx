import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import { initLlama } from 'llama.rn';
import RNFS from 'react-native-fs';

interface Message {
  role: string;
  content: string;
}

const DO_DAI_OPTIONS = [
  { label: 'Ngắn (Vừa đủ)', value: 128 },
  { label: 'Vừa (Mặc định)', value: 384 },
  { label: 'Dài (Chi tiết)', value: 768 },
  { label: 'Siêu dài (⚠️ Lâu & Tốn pin!)', value: 1536 },
];

// Đường dẫn file lưu lịch sử chat ẩn trong máy
const HISTORY_FILE = `${RNFS.DocumentDirectoryPath}/chat_history.json`;

export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [statusText, setStatusText] = useState('Khởi động AI');
  const [showSettings, setShowSettings] = useState(false);
  const [selectedTokens, setSelectedTokens] = useState(384);
  const llamaContext = useRef<any>(null);
  const scrollViewRef = useRef<ScrollView>(null);

  // 1. TỰ ĐỘNG TẢI LỊCH SỬ KHI MỞ APP
  useEffect(() => {
    const loadHistory = async () => {
      try {
        const exists = await RNFS.exists(HISTORY_FILE);
        if (exists) {
          const data = await RNFS.readFile(HISTORY_FILE, 'utf8');
          setMessages(JSON.parse(data));
        }
      } catch (error) {
        console.log('Không có lịch sử cũ hoặc lỗi tải:', error);
      }
    };
    loadHistory();
  }, []);

  // Hàm lưu lịch sử vào bộ nhớ điện thoại
  const saveHistory = async (newMessages: Message[]) => {
    try {
      await RNFS.writeFile(HISTORY_FILE, JSON.stringify(newMessages), 'utf8');
    } catch (error) {
      console.error('Lỗi lưu lịch sử:', error);
    }
  };

  // Hàm xóa lịch sử
  const clearHistory = () => {
    Alert.alert(
      'Xóa lịch sử',
      'Bạn có chắc chắn muốn xóa toàn bộ cuộc trò chuyện?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa sạch',
          style: 'destructive',
          onPress: async () => {
            setMessages([]);
            await saveHistory([]);
            setShowSettings(false);
          },
        },
      ],
    );
  };

  const loadModel = async () => {
    try {
      setIsThinking(true);
      setStatusText('Đang nạp AI vào RAM...');
      const modelName = 'qwen2.5-1.5b-instruct-q4_k_m.gguf';
      const destPath = `${RNFS.DocumentDirectoryPath}/${modelName}`;
      const exists = await RNFS.exists(destPath);
      if (!exists) {
        await RNFS.copyFileAssets(modelName, destPath);
      }
      llamaContext.current = await initLlama({
        model: destPath,
        use_mlock: true,
        n_ctx: 2048,
      });
      setIsModelLoaded(true);
      setIsThinking(false);
    } catch (error) {
      console.error(error);
      setStatusText('Lỗi khởi động!');
      setIsThinking(false);
    }
  };

  // Hàm gửi tin nhắn (Đã độ thêm Trí Nhớ)
  const sendMessage = async () => {
    if (!inputText.trim() || !llamaContext.current) return;

    // 1. Tạo danh sách tin nhắn MỚI NHẤT (Cũ + Tin nhắn vừa gõ)
    const newUserMsg = { role: 'user', content: inputText };
    const currentMessages = [...messages, newUserMsg];

    // Cập nhật lên màn hình
    setMessages(currentMessages);
    setInputText('');
    setIsThinking(true);

    // ==========================================
    // 2. KỸ THUẬT NHỒI NHÉT LỊCH SỬ (PROMPT ENGINEERING)
    // ==========================================

    // Bước A: Bắt đầu bằng việc "Tẩy não" và định hướng cho AI (System Prompt)
    let prompt = `<|im_start|>system\nBạn là một trợ lý AI thông minh, thân thiện. Hãy luôn trả lời bằng tiếng Việt.<|im_end|>\n`;

    // Bước B: Cắt lấy 8 tin nhắn gần nhất (Tránh việc gửi lịch sử quá dài làm tràn RAM điện thoại)
    const recentMessages = currentMessages.slice(-8);

    // Bước C: Vòng lặp dán tất cả tin nhắn cũ vào Prompt
    recentMessages.forEach(msg => {
      prompt += `<|im_start|>${msg.role}\n${msg.content}<|im_end|>\n`;
    });

    // Bước D: Đặt mic chờ sẵn để AI trả lời
    prompt += `<|im_start|>assistant\n`;

    // ==========================================

    try {
      // 3. Gửi toàn bộ cục Prompt siêu dài đó cho AI đọc
      const response = await llamaContext.current.completion({
        prompt: prompt,
        n_predict: 512, // Cho phép AI nói dài tối đa 512 chữ
      });

      // 4. Nhận kết quả và in ra màn hình
      const newAiMsg = { role: 'assistant', content: response.text };
      setMessages(prev => [...prev, newAiMsg]);
    } catch (error) {
      console.error(error);
    } finally {
      setIsThinking(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Text style={styles.headerText}>🤖 Trợ lý AI Offline</Text>
          <TouchableOpacity
            onPress={() => setShowSettings(true)}
            style={styles.btnSettings}
          >
            <Text style={styles.btnSettingsText}>⚙️</Text>
          </TouchableOpacity>
        </View>

        {!isModelLoaded ? (
          <TouchableOpacity
            style={styles.btnLoad}
            onPress={loadModel}
            disabled={isThinking}
          >
            <Text style={styles.btnText}>{statusText}</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.statusOk}>
            ✅ AI đã sẵn sàng (Độ dài: {selectedTokens})
          </Text>
        )}
      </View>

      <ScrollView
        style={styles.chatBox}
        ref={scrollViewRef}
        onContentSizeChange={() =>
          scrollViewRef.current?.scrollToEnd({ animated: true })
        }
      >
        {messages.map((msg, index) => (
          <View
            key={index}
            style={msg.role === 'user' ? styles.msgUser : styles.msgAi}
          >
            <Text style={msg.role === 'user' ? styles.txtUser : styles.txtAi}>
              {msg.content}
            </Text>
          </View>
        ))}
        {isThinking && isModelLoaded && (
          <ActivityIndicator
            size="small"
            color="#0084ff"
            style={{ marginBottom: 20 }}
          />
        )}
      </ScrollView>

      <View style={styles.inputBox}>
        <TextInput
          style={styles.input}
          placeholder="Hỏi tôi bất cứ điều gì..."
          value={inputText}
          onChangeText={setInputText}
          editable={isModelLoaded && !isThinking}
        />
        <TouchableOpacity
          style={styles.btnSend}
          onPress={sendMessage}
          disabled={!isModelLoaded || isThinking}
        >
          <Text style={styles.btnText}>Gửi</Text>
        </TouchableOpacity>
      </View>

      {/* MODAL CÀI ĐẶT & LỊCH SỬ */}
      <Modal visible={showSettings} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>⚙️ Cài đặt & Lịch sử</Text>

            <Text style={styles.modalSubTitle}>Chọn độ dài câu trả lời:</Text>
            {DO_DAI_OPTIONS.map(option => (
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.modalOption,
                  selectedTokens === option.value && styles.modalOptionSelected,
                ]}
                onPress={() => setSelectedTokens(option.value)}
              >
                <Text
                  style={[
                    styles.modalOptionText,
                    selectedTokens === option.value &&
                      styles.modalOptionTextSelected,
                  ]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity style={styles.btnClear} onPress={clearHistory}>
              <Text style={styles.btnClearText}>
                🗑️ Xóa sạch lịch sử trò chuyện
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.btnModalClose}
              onPress={() => setShowSettings(false)}
            >
              <Text style={styles.btnText}>Đóng lại</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  header: {
    padding: 15,
    backgroundColor: '#fff',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: '#ddd',
    elevation: 3,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    justifyContent: 'space-between',
  },
  headerText: { fontSize: 20, fontWeight: 'bold', color: '#333' },
  btnSettings: { padding: 5 },
  btnSettingsText: { fontSize: 24 },
  btnLoad: {
    marginTop: 10,
    backgroundColor: '#ff5722',
    padding: 10,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
  },
  statusOk: { marginTop: 10, color: 'green', fontWeight: 'bold', fontSize: 13 },
  chatBox: { flex: 1, padding: 15 },
  msgUser: {
    alignSelf: 'flex-end',
    backgroundColor: '#0084ff',
    padding: 12,
    borderRadius: 15,
    marginBottom: 10,
    maxWidth: '80%',
  },
  msgAi: {
    alignSelf: 'flex-start',
    backgroundColor: '#e4e6eb',
    padding: 12,
    borderRadius: 15,
    marginBottom: 10,
    maxWidth: '80%',
  },
  txtUser: { color: '#fff', fontSize: 15 },
  txtAi: { color: '#1c1e21', fontSize: 15 },
  inputBox: {
    flexDirection: 'row',
    padding: 10,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderColor: '#ddd',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 20,
    paddingHorizontal: 15,
    height: 45,
    backgroundColor: '#f9f9f9',
  },
  btnSend: {
    backgroundColor: '#0084ff',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 20,
    marginLeft: 10,
  },
  btnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    width: '100%',
    padding: 25,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
    color: '#333',
  },
  modalSubTitle: {
    alignSelf: 'flex-start',
    color: '#666',
    marginBottom: 10,
    fontWeight: 'bold',
  },
  modalOption: {
    width: '100%',
    padding: 15,
    borderBottomWidth: 1,
    borderColor: '#eee',
  },
  modalOptionSelected: {
    backgroundColor: '#e6f7ff',
    borderColor: '#0084ff',
    borderWidth: 1,
    borderRadius: 8,
  },
  modalOptionText: { color: '#333', fontSize: 16 },
  modalOptionTextSelected: {
    color: '#0084ff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  btnClear: {
    marginTop: 20,
    backgroundColor: '#ffebee',
    padding: 15,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ffcdd2',
  },
  btnClearText: { color: '#d32f2f', fontWeight: 'bold', fontSize: 16 },
  btnModalClose: {
    marginTop: 15,
    backgroundColor: '#333',
    padding: 15,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
  },
});
